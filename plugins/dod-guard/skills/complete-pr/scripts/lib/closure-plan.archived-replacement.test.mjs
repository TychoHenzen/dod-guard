import assert from "node:assert/strict";
import test from "node:test";
import { planClosures } from "./closure-plan.mjs";
import { supersedesBody } from "./harness/closure-bodies.mjs";
import { DELIVERIES, REPOSITORY } from "./harness/closure-deliveries.mjs";
import { completionComment, issue, item, pull } from "./harness/closure-entries.mjs";
import { holdOf } from "./harness/closure-reads.mjs";
import { recordedSnapshot } from "./harness/closure-snapshots.mjs";

const SPLIT = 777;
const DELIVERED = 840;
const UNDELIVERED = 841;

function deliveredRoot(root) {
  return {
    item: item(root, "Done", { linked: [DELIVERIES[root].pull] }),
    issue: issue(root, { state: "closed", body: supersedesBody([SPLIT]), comments: [completionComment(root)] }),
    pulls: [pull(root)],
  };
}

// Closed as not planned with no delivery, so nothing verifies it.
function undeliveredRoot(root) {
  return {
    item: item(root, "Done"),
    // biome-ignore lint/style/useNamingConvention: object keys mirror the GitHub REST field names.
    issue: { ...issue(root, { state: "closed", body: supersedesBody([SPLIT]) }), state_reason: "not_planned" },
    pulls: [],
  };
}

// Open #777 was split into #840 and #841. `archived` lists the replacements whose Project item is
// archived: their records sit under `archivedReplacements` and not in the snapshot's own lists.
function splitSnapshot({ delivered, archived }) {
  const snapshot = {
    repository: REPOSITORY,
    defaultBranch: "master",
    project: recordedSnapshot().project,
    items: [item(SPLIT, "Backlog")],
    issues: [issue(SPLIT)],
    pullRequests: [],
  };
  const away = { items: [], issues: [], pullRequests: [] };
  const placeOf = (root) => [snapshot, away][Number(archived.includes(root))];
  for (const root of delivered) {
    const made = deliveredRoot(root);
    const target = placeOf(root);
    target.items.push(made.item);
    target.issues.push(made.issue);
    target.pullRequests.push(...made.pulls);
  }
  for (const root of [UNDELIVERED].filter((number) => !delivered.includes(number))) {
    const made = undeliveredRoot(root);
    const target = placeOf(root);
    target.items.push(made.item);
    target.issues.push(made.issue);
  }
  if (archived.length > 0) {
    snapshot.archivedReplacements = away;
  }
  return snapshot;
}

function closeOf(plan, number) {
  return plan.closes.find((close) => close.issue === number);
}

test("E1: an undelivered archived replacement keeps the split original held and is named by the hold", () => {
  const snapshot = splitSnapshot({ delivered: [DELIVERED], archived: [UNDELIVERED] });
  const plan = planClosures(snapshot);
  assert.equal(closeOf(plan, SPLIT), undefined);
  assert.deepEqual(holdOf(plan, SPLIT).reasons, ["root #841 unverified: completion evidence missing"]);
});

test("E1: the same split with the undelivered replacement unarchived holds the original the same way", () => {
  const plan = planClosures(splitSnapshot({ delivered: [DELIVERED], archived: [] }));
  assert.deepEqual(holdOf(plan, SPLIT).reasons, ["root #841 unverified: completion evidence missing"]);
});

test("E1: both replacements archived and the delivered one verified still hold the original on the other", () => {
  const plan = planClosures(splitSnapshot({ delivered: [DELIVERED], archived: [DELIVERED, UNDELIVERED] }));
  assert.equal(closeOf(plan, SPLIT), undefined);
  assert.deepEqual(holdOf(plan, SPLIT).reasons, ["root #841 unverified: completion evidence missing"]);
});

test("E2: a delivered replacement that was archived afterwards still closes the original as completed", () => {
  const snapshot = splitSnapshot({ delivered: [DELIVERED], archived: [DELIVERED] });
  snapshot.items = snapshot.items.filter(({ content }) => content.number !== UNDELIVERED);
  snapshot.issues = snapshot.issues.filter(({ number }) => number !== UNDELIVERED);
  const plan = planClosures(snapshot);
  const close = closeOf(plan, SPLIT);
  assert.equal(close.rule, "replaced-original");
  assert.equal(close.stateReason, "completed");
  const { pull: pullRequest, merge } = DELIVERIES[DELIVERED];
  assert.deepEqual(
    close.roots.map(({ root, pullRequest: pr, mergeCommit }) => ({ root, pullRequest: pr, mergeCommit })),
    [{ root: DELIVERED, pullRequest, mergeCommit: merge }],
  );
  assert.ok(
    close.comment.includes(
      `Superseded by #${DELIVERED}, delivered by pull request #${pullRequest} at merge commit ${merge}.`,
    ),
    close.comment,
  );
  assert.equal(holdOf(plan, SPLIT), undefined);
});

test("Keeps: the plan never closes, repairs, holds or reports an archived replacement itself", () => {
  const plan = planClosures(splitSnapshot({ delivered: [DELIVERED], archived: [UNDELIVERED] }));
  const touched = [...plan.closes.map(({ issue: n }) => n), ...plan.holds.map(({ issue: n }) => n)];
  assert.ok(!touched.includes(UNDELIVERED), touched.join(", "));
  assert.deepEqual(plan.statusRepairs, []);
  assert.ok(!plan.reports.some(({ issue: n }) => n === UNDELIVERED), JSON.stringify(plan.reports));
  assert.ok(!plan.deliveries.some(({ root }) => root === UNDELIVERED), JSON.stringify(plan.deliveries));
});

test("Keeps: a snapshot without archivedReplacements plans as before", () => {
  const snapshot = splitSnapshot({ delivered: [DELIVERED, UNDELIVERED], archived: [] });
  assert.equal(Object.hasOwn(snapshot, "archivedReplacements"), false);
  assert.equal(closeOf(planClosures(snapshot), SPLIT).stateReason, "completed");
});

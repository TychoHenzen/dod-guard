import assert from "node:assert/strict";
import test from "node:test";
import { planClosures } from "./closure-plan.mjs";
import { DELIVERIES } from "./harness/closure-deliveries.mjs";
import { holdOf } from "./harness/closure-reads.mjs";
import { splitSnapshot } from "./harness/closure-split.mjs";

const SPLIT = 777;
const DELIVERED = 840;
const UNDELIVERED = 841;

// Open #777 was split into #840 and #841. `archived` lists the replacements
// whose Project item is archived.
function splitOf({ delivered, archived }) {
  return splitSnapshot({ split: SPLIT, replacements: [DELIVERED, UNDELIVERED], delivered, archived });
}

function closeOf(plan, number) {
  return plan.closes.find((close) => close.issue === number);
}

test("E1: an undelivered archived replacement keeps the split original held and is named by the hold", () => {
  const snapshot = splitOf({ delivered: [DELIVERED], archived: [UNDELIVERED] });
  const plan = planClosures(snapshot);
  assert.equal(closeOf(plan, SPLIT), undefined);
  assert.deepEqual(holdOf(plan, SPLIT).reasons, ["root #841 unverified: completion evidence missing"]);
});

test("E1: the same split with the undelivered replacement unarchived holds the original the same way", () => {
  const plan = planClosures(splitOf({ delivered: [DELIVERED], archived: [] }));
  assert.deepEqual(holdOf(plan, SPLIT).reasons, ["root #841 unverified: completion evidence missing"]);
});

test("E1: both replacements archived and the delivered one verified still hold the original on the other", () => {
  const plan = planClosures(splitOf({ delivered: [DELIVERED], archived: [DELIVERED, UNDELIVERED] }));
  assert.equal(closeOf(plan, SPLIT), undefined);
  assert.deepEqual(holdOf(plan, SPLIT).reasons, ["root #841 unverified: completion evidence missing"]);
});

test("E2: a delivered replacement that was archived afterwards still closes the original as completed", () => {
  const snapshot = splitOf({ delivered: [DELIVERED], archived: [DELIVERED] });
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
  const plan = planClosures(splitOf({ delivered: [DELIVERED], archived: [UNDELIVERED] }));
  const touched = [...plan.closes.map(({ issue: n }) => n), ...plan.holds.map(({ issue: n }) => n)];
  assert.ok(!touched.includes(UNDELIVERED), touched.join(", "));
  assert.deepEqual(plan.statusRepairs, []);
  assert.ok(!plan.reports.some(({ issue: n }) => n === UNDELIVERED), JSON.stringify(plan.reports));
  assert.ok(!plan.deliveries.some(({ root }) => root === UNDELIVERED), JSON.stringify(plan.deliveries));
});

test("Keeps: a snapshot without archivedReplacements plans as before", () => {
  const snapshot = splitOf({ delivered: [DELIVERED, UNDELIVERED], archived: [] });
  assert.equal(Object.hasOwn(snapshot, "archivedReplacements"), false);
  assert.equal(closeOf(planClosures(snapshot), SPLIT).stateReason, "completed");
});

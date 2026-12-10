// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { applyClosures } from "./closure-apply.mjs";
import { planClosures } from "./closure-plan.mjs";
import { supersedesBody } from "./harness/closure-bodies.mjs";
import { DELIVERIES, REPOSITORY } from "./harness/closure-deliveries.mjs";
import { completionComment, issue, item, pull } from "./harness/closure-entries.mjs";
import { mutating } from "./harness/closure-fake-calls.mjs";
import { fakeGitHub } from "./harness/closure-fake-github.mjs";
import { holdOf } from "./harness/closure-reads.mjs";
import { recordedSnapshot } from "./harness/closure-snapshots.mjs";

const SPLIT = 777;
const FIRST_REPLACEMENT = 840;
const SECOND_REPLACEMENT = 841;
const REPLACEMENTS = [FIRST_REPLACEMENT, SECOND_REPLACEMENT];
// An open third replacement whose supersedes record names #777 but cannot be read.
const UNREADABLE_REPLACEMENT = 842;
// An open issue with no sub-issues that no replacement names.
const UNSPLIT = 900;
const EVIDENCE_HEAD = /^## Closure evidence\n\n<!-- dod-guard-closure-evidence -->\n/;
const FIRST_DELIVERY_LINE = /Superseded by #840, delivered by pull request #901/;
const SECOND_DELIVERY_LINE = /Superseded by #841, delivered by pull request #902/;
const SECOND_NO_LONGER_VERIFIES = /root #841 no longer verifies/;

// How each replacement stands: merged with a verified completion record, still open in Todo with
// no pull request, or closed as not planned with no delivery.
const REPLACEMENT_STATES = {
  delivered: (root, body) => ({
    item: item(root, "Done", { linked: [DELIVERIES[root].pull] }),
    issue: issue(root, { state: "closed", body, comments: [completionComment(root)] }),
    pulls: [pull(root)],
  }),
  open: (root, body) => ({ item: item(root, "Todo"), issue: issue(root, { body }), pulls: [] }),
  notPlanned: (root, body) => ({
    item: item(root, "Done"),
    // biome-ignore lint/style/useNamingConvention: object keys mirror the GitHub REST field names.
    issue: { ...issue(root, { state: "closed", body }), state_reason: "not_planned" },
    pulls: [],
  }),
};

// Open #777 has no sub-issues and no parent. It was split into #840 and #841, and each names it in
// its supersedes record. `states` maps a replacement to a REPLACEMENT_STATES key; the default is
// delivered.
function splitSnapshot(states = {}) {
  const snapshot = {
    repository: REPOSITORY,
    defaultBranch: "master",
    project: recordedSnapshot().project,
    items: [item(SPLIT, "Backlog")],
    issues: [issue(SPLIT)],
    pullRequests: [],
  };
  for (const root of REPLACEMENTS) {
    const made = REPLACEMENT_STATES[states[root] ?? "delivered"](root, supersedesBody([SPLIT]));
    snapshot.items.push(made.item);
    snapshot.issues.push(made.issue);
    snapshot.pullRequests.push(...made.pulls);
  }
  return snapshot;
}

function closeOf(plan, number) {
  return plan.closes.find((close) => close.issue === number);
}

test("E1: a split issue closes as completed once every replacement is verified", () => {
  const plan = planClosures(splitSnapshot());
  const close = closeOf(plan, SPLIT);
  assert.equal(close.rule, "replaced-original");
  assert.equal(close.stateReason, "completed");
  assert.deepEqual(
    close.roots,
    REPLACEMENTS.map((root) => ({
      root,
      pullRequest: DELIVERIES[root].pull,
      mergeCommit: DELIVERIES[root].merge,
      trustedHeadSha: DELIVERIES[root].head,
    })),
  );
  assert.equal(holdOf(plan, SPLIT), undefined);
  assert.deepEqual(plan.holds, []);
});

test("E2: the closing comment names each replacement with its pull request and merge commit", () => {
  const { comment } = closeOf(planClosures(splitSnapshot()), SPLIT);
  assert.match(comment, EVIDENCE_HEAD);
  for (const root of REPLACEMENTS) {
    const { pull: number, merge } = DELIVERIES[root];
    assert.ok(
      comment.includes(`Superseded by #${root}, delivered by pull request #${number} at merge commit ${merge}.`),
      comment,
    );
  }
  assert.ok(comment.includes("The completion evidence on #840 and #841 matches the live pull request readback"));
});

test("E3: while one replacement is undelivered the hold names it and not the delivered one", () => {
  const plan = planClosures(splitSnapshot({ 841: "open" }));
  assert.equal(closeOf(plan, SPLIT), undefined);
  const { reasons } = holdOf(plan, SPLIT);
  assert.deepEqual(reasons, ["root #841 unverified: completion evidence missing"]);
  assert.ok(!reasons.some((reason) => reason.includes("#840")), JSON.stringify(reasons));
});

test("the split issue is held before its last replacement delivers and closes after", () => {
  const before = planClosures(splitSnapshot({ 840: "open", 841: "open" }));
  assert.deepEqual(holdOf(before, SPLIT).reasons, [
    "root #840 unverified: completion evidence missing",
    "root #841 unverified: completion evidence missing",
  ]);
  assert.ok(holdOf(planClosures(splitSnapshot({ 840: "open" })), SPLIT).reasons[0].startsWith("root #840 "));
  assert.equal(closeOf(planClosures(splitSnapshot()), SPLIT).stateReason, "completed");
});

test("a replacement closed as not planned without a delivery keeps the split issue held", () => {
  const plan = planClosures(splitSnapshot({ 841: "notPlanned" }));
  assert.equal(closeOf(plan, SPLIT), undefined);
  assert.deepEqual(holdOf(plan, SPLIT).reasons, ["root #841 unverified: completion evidence missing"]);
});

// Both replacements delivered, plus open #842 whose supersedes record holds `numbers` and cannot be
// read.
function unreadableSnapshot(numbers) {
  const snapshot = splitSnapshot();
  snapshot.items.push(item(UNREADABLE_REPLACEMENT, "Todo"));
  snapshot.issues.push(issue(UNREADABLE_REPLACEMENT, { body: supersedesBody(numbers) }));
  return snapshot;
}

test("a replacement whose supersedes record cannot be read keeps the split issue held", () => {
  const plan = planClosures(unreadableSnapshot([SPLIT, SPLIT]));
  assert.equal(closeOf(plan, SPLIT), undefined);
  assert.deepEqual(holdOf(plan, SPLIT).reasons, ["root #842 may also name #777: its supersedes record cannot be read"]);
  assert.deepEqual(holdOf(plan, UNREADABLE_REPLACEMENT).reasons, ["supersedes record repeats an issue number"]);
});

test("an unreadable record that never spells the split issue's number leaves its close alone", () => {
  const plan = planClosures(unreadableSnapshot(["#911"]));
  assert.equal(closeOf(plan, SPLIT).stateReason, "completed");
  assert.equal(holdOf(plan, SPLIT), undefined);
  assert.deepEqual(holdOf(plan, UNREADABLE_REPLACEMENT).reasons, ['supersedes record has malformed entry "#911"']);
});

test("a hierarchy request never closes the split issue as not planned", () => {
  const held = planClosures(splitSnapshot({ 841: "open" }), { hierarchy: SPLIT });
  assert.equal(closeOf(held, SPLIT), undefined);
  assert.ok(holdOf(held, SPLIT).reasons.includes("has no sub-issues"), JSON.stringify(held.holds));
  const delivered = closeOf(planClosures(splitSnapshot(), { hierarchy: SPLIT }), SPLIT);
  assert.deepEqual([delivered.rule, delivered.stateReason], ["replaced-original", "completed"]);
});

test("a hierarchy request on an open issue with no sub-issues and no replacement holds it", () => {
  const snapshot = splitSnapshot();
  snapshot.items.push(item(UNSPLIT, "Backlog"));
  snapshot.issues.push(issue(UNSPLIT));
  const plan = planClosures(snapshot, { hierarchy: UNSPLIT });
  assert.equal(closeOf(plan, UNSPLIT), undefined);
  assert.deepEqual(holdOf(plan, UNSPLIT).reasons, ["has no sub-issues"]);
});

test("apply posts the evidence naming both replacements, closes the split issue, and sets Done", () => {
  const snapshot = splitSnapshot();
  const github = fakeGitHub(snapshot);
  assert.deepEqual(applyClosures(snapshot, { runner: github.runner }).applied, [SPLIT]);
  const closed = github.state.issues.get(SPLIT);
  assert.deepEqual([closed.state, closed.state_reason], ["closed", "completed"]);
  assert.equal(closed.comments.length, 1);
  assert.match(closed.comments[0].body, FIRST_DELIVERY_LINE);
  assert.match(closed.comments[0].body, SECOND_DELIVERY_LINE);
  assert.equal(github.state.statuses.get(`PVTI_${SPLIT}`), "Done");
});

test("apply re-reads every replacement and stops before writing when one no longer verifies", () => {
  const snapshot = splitSnapshot();
  const github = fakeGitHub(snapshot);
  const [record] = github.state.issues.get(SECOND_REPLACEMENT).comments;
  record.body = record.body.replace("[]", '["AC-11"]');
  assert.throws(() => applyClosures(snapshot, { runner: github.runner }), SECOND_NO_LONGER_VERIFIES);
  assert.deepEqual(github.calls.filter(mutating), []);
});

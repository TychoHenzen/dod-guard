import assert from "node:assert/strict";
import test from "node:test";
import { planClosures } from "./closure-plan.mjs";
import { DELIVERIES } from "./harness/closure-deliveries.mjs";
import { holdOf } from "./harness/closure-reads.mjs";
import { REPLACEMENTS, SPLIT, splitSnapshot } from "./harness/closure-split-states.mjs";

const EVIDENCE_HEAD = /^## Closure evidence\n\n<!-- dod-guard-closure-evidence -->\n/;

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

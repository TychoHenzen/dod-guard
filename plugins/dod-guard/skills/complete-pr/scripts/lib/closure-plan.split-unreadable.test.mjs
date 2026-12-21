import assert from "node:assert/strict";
import test from "node:test";
import { planClosures } from "./closure-plan.mjs";
import { supersedesBody } from "./harness/closure-bodies.mjs";
import { issue, item } from "./harness/closure-entries.mjs";
import { holdOf } from "./harness/closure-reads.mjs";
import { SPLIT, splitSnapshot, UNREADABLE_REPLACEMENT, UNSPLIT } from "./harness/closure-split-states.mjs";

function closeOf(plan, number) {
  return plan.closes.find((close) => close.issue === number);
}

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

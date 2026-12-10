import assert from "node:assert/strict";
import test from "node:test";
import { planClosures } from "./closure-plan.mjs";
import { archive, handClosed } from "./harness/closure-hand-closed.mjs";
import { holdOf } from "./harness/closure-reads.mjs";

// The parent walk judges sub-issues through closureEvidence with purpose "delivered", which the
// report rule does not touch, so an open parent still waits on its abandoned sub-issues.
test("an open parent of not_planned hand-closed sub-issues is held as before", () => {
  const plan = planClosures(handClosed("not_planned", { parentOpen: true }));
  assert.deepEqual(plan.reports, []);
  assert.deepEqual(plan.closes, []);
  const unverified = (child) => `child #${child} closed without verified evidence: completion evidence missing`;
  assert.deepEqual(holdOf(plan, 684).reasons, [779, 780, 781, 782].map(unverified));
});

test("an open parent whose sub-issue is archived is held with that sub-issue's readback missing", () => {
  const snapshot = handClosed("not_planned", { parentOpen: true });
  archive(snapshot, 779);
  const plan = planClosures(snapshot);
  assert.deepEqual(plan.closes, []);
  assert.equal(holdOf(plan, 684).reasons[0], "child #779 readback missing");
});

test("a closed sub-issue whose parent is archived holds that parent with its readback missing", () => {
  const snapshot = handClosed("not_planned");
  archive(snapshot, 684);
  const plan = planClosures(snapshot);
  assert.deepEqual(plan.closes, []);
  assert.deepEqual(holdOf(plan, 684), { issue: 684, reasons: ["issue #684 readback missing"] });
});

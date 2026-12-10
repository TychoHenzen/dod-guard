import assert from "node:assert/strict";
import test from "node:test";
import { planClosures } from "./closure-plan.mjs";
import { completionComment } from "./harness/closure-entries.mjs";
import { handClosed } from "./harness/closure-hand-closed.mjs";
import { recordedSnapshot } from "./harness/closure-snapshots.mjs";

const HAND_CLOSED = [684, 779, 780, 781, 782, 875];
const JSON_BLOCK = /```json[\s\S]*```/;

test("an owner's not_planned hand close is not reported, and a completed one still is", () => {
  const abandoned = planClosures(handClosed("not_planned"));
  assert.deepEqual(
    abandoned.reports.filter((report) => HAND_CLOSED.includes(report.issue)),
    [],
  );
  assert.deepEqual(abandoned.closes, []);
  assert.deepEqual(abandoned.statusRepairs, []);
  assert.deepEqual(abandoned.holds, []);

  const completed = planClosures(handClosed("completed"));
  const missing = ["completion evidence missing"];
  assert.deepEqual(
    completed.reports,
    HAND_CLOSED.map((number) => ({ issue: number, kind: "unverified-closed", missing })),
  );
});

test("a not_planned original named by an unverified root is still reported with the root's reasons", () => {
  const snapshot = recordedSnapshot({ roots: [840], record: { 840: null } });
  Object.assign(
    snapshot.issues.find(({ number }) => number === 777),
    { state: "closed", state_reason: "not_planned" },
  );
  const plan = planClosures(snapshot);
  assert.deepEqual(
    plan.reports.find((report) => report.issue === 777),
    {
      issue: 777,
      kind: "unverified-closed",
      missing: ["root #840 unverified: completion evidence missing"],
    },
  );
});

test("a not_planned close with a malformed completion record is still reported", () => {
  const snapshot = handClosed("not_planned");
  const malformed = completionComment(840).body.replace(JSON_BLOCK, "```json\n{ not json\n```");
  snapshot.issues.find(({ number }) => number === 875).comments = [{ id: 87_501, body: malformed }];
  assert.deepEqual(
    planClosures(snapshot).reports.find((report) => report.issue === 875),
    {
      issue: 875,
      kind: "unverified-closed",
      missing: ["completion evidence record is not valid JSON"],
    },
  );
});

test("an open issue on Done is judged as before whatever its state_reason", () => {
  for (const stateReason of ["not_planned", null]) {
    const snapshot = handClosed("not_planned");
    Object.assign(
      snapshot.issues.find(({ number }) => number === 875),
      { state: "open", state_reason: stateReason },
    );
    assert.deepEqual(
      planClosures(snapshot).reports.find((report) => report.issue === 875),
      { issue: 875, kind: "unverified-closed", missing: ["completion evidence missing"] },
      String(stateReason),
    );
  }
});

import assert from "node:assert/strict";
import test from "node:test";
import { planClosures } from "./closure-plan.mjs";
import { renderClosureEvidence } from "./closure-records.mjs";
import { quotingComment } from "./harness/closure-bodies.mjs";
import { REPOSITORY } from "./harness/closure-deliveries.mjs";
import { issue, item } from "./harness/closure-entries.mjs";
import { itemOf, setField } from "./harness/closure-project-fields.mjs";
import { holdOf } from "./harness/closure-reads.mjs";
import { recordedSnapshot } from "./harness/closure-snapshots.mjs";

function closeOf(plan, issue) {
  return plan.closes.find((close) => close.issue === issue);
}

test("status repair leaves a close with no completion record or closure comment alone", () => {
  const snapshot = recordedSnapshot({ roots: [818], record: { 818: null } });
  setField(itemOf(snapshot, 818), "Status", { name: "In Progress" });
  Object.assign(
    snapshot.issues.find(({ number }) => number === 818),
    { state_reason: "completed" },
  );
  assert.deepEqual(planClosures(snapshot).statusRepairs, []);
});

test("a comment quoting the closure marker is not closure evidence", () => {
  const snapshot = recordedSnapshot();
  const epic = snapshot.issues.find(({ number }) => number === 683);
  Object.assign(epic, {
    state: "closed",
    state_reason: "completed",
    comments: [quotingComment(7001, ["closure"])],
    parent: { repository: REPOSITORY, number: 684 },
  });
  snapshot.items.push(item(684, "Backlog"));
  snapshot.issues.push(issue(684, { children: [683], body: "## Acceptance criteria\n\n- [ ] Done by #683\n" }));
  const plan = planClosures(snapshot);
  assert.deepEqual(plan.statusRepairs, []);
  assert.equal(closeOf(plan, 684), undefined);
  assert.deepEqual(holdOf(plan, 684).reasons, [
    "child #683 closed without verified evidence: completion evidence missing",
  ]);
  assert.deepEqual(
    plan.reports.find((report) => report.issue === 683),
    { issue: 683, kind: "unverified-closed", missing: ["completion evidence missing"] },
  );
});

test("status repair counts only real closure evidence beside a quoting comment", () => {
  const snapshot = recordedSnapshot({ roots: [840] });
  const original = snapshot.issues.find(({ number }) => number === 777);
  Object.assign(original, {
    state: "closed",
    state_reason: "completed",
    comments: [
      {
        id: 7002,
        body: renderClosureEvidence({ issue: 777, stateReason: "completed", evidence: ["Superseded by #840."] }),
      },
      quotingComment(7001, ["closure"]),
    ],
  });
  const plan = planClosures(snapshot);
  assert.deepEqual(plan.statusRepairs, [{ issue: 777, itemId: "PVTI_777", status: "Backlog" }]);
  assert.equal(closeOf(plan, 777), undefined);
});

// A target issue listed twice is ambiguous: its one hold names the duplicate, and it is never
// reported as a closed record without evidence.
test("a target issue listed twice is held as a duplicate and reported nowhere", () => {
  const snapshot = recordedSnapshot();
  snapshot.items.push(item(2001, "Backlog"));
  snapshot.issues.push(issue(2001), issue(2001));
  const plan = planClosures(snapshot);
  assert.deepEqual(holdOf(plan, 2001), { issue: 2001, reasons: ["duplicate issue record"] });
  assert.equal(
    plan.reports.find((report) => report.issue === 2001),
    undefined,
  );
});

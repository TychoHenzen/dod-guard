import assert from "node:assert/strict";
import test from "node:test";
import { classify, groupOf, issue, item, REPOSITORY, ref, snapshot } from "./harness/queue-snapshot.mjs";

const OPEN_250 = { repository: REPOSITORY, number: 250, state: "open" };

test("an In Progress delivery without an open PR respects a newly added blocker", () => {
  const input = snapshot({
    items: [item(94, "In Progress"), item(253, "Todo")],
    issues: [issue(94, { blockedBy: [{ ...OPEN_250, number: 249 }] }), issue(253)],
    branches: [{ name: "codex/94-milestone-6-four-makers-and-eight-ship-roles" }],
  });
  const result = classify(input);
  assert.deepEqual(groupOf(result, 94).decision.reasons, ["issue #94 is blocked by " + REPOSITORY + "#249"]);
  assert.equal(groupOf(result, 94).decision.kind, "hold");
  assert.equal(result.selected.rootIssueNumber, 253);
});

test("an unfinished In Progress delivery resumes after its external blocker closes", () => {
  const input = snapshot({
    items: [item(94, "In Progress"), item(253, "Todo")],
    issues: [issue(94, { blockedBy: [{ ...OPEN_250, number: 249, state: "closed" }] }), issue(253)],
  });
  assert.equal(groupOf(classify(input), 94).decision.kind, "in-progress");
});

test("an In Progress delivery without an open PR fails closed on unknown blockers", () => {
  const input = snapshot({ items: [item(94, "In Progress")], issues: [issue(94)] });
  delete input.issues[0].blockedBy;
  assert.deepEqual(groupOf(classify(input), 94).decision.reasons, ["issue #94 blocked_by relationship missing"]);
});

test("a same-delivery blocker does not prevent an In Progress parent from resuming", () => {
  const input = snapshot({
    items: [item(94, "In Progress"), item(95, "Todo", { parent: ref(94) })],
    issues: [
      issue(94, { children: [ref(95)], blockedBy: [{ ...OPEN_250, number: 95 }] }),
      issue(95, { parent: ref(94) }),
    ],
  });
  assert.equal(groupOf(classify(input), 94).decision.kind, "in-progress");
});

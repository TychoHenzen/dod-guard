import assert from "node:assert/strict";
import test from "node:test";
import { classify, groupOf, issue, item, ref, snapshot } from "./harness/queue-snapshot.mjs";
import { renderRefineRequest } from "./refine-request-record.mjs";
import { REFINED_BODY } from "./refined-body.test-support.mjs";

const UNREFINED_BODY = "## Outcome\n\nProse only.\n";
const OPEN_BLOCKER = { repository: "TychoHenzen/dod-guard", number: 250, state: "open" };
const REQUEST = [
  { id: 9101, body: renderRefineRequest({ reason: "drop scope item 1 after #250" }), author_association: "OWNER" },
];
const REQUEST_REASON = "issue #100 asks to be refined again: drop scope item 1 after #250";

function withIssues(items, issues) {
  return snapshot({ items, issues });
}

test("a Todo root whose body has no refinement records is needs-refinement and the next group is selected", () => {
  const input = withIssues([item(100, "Todo"), item(101, "Todo")], [issue(100, { body: UNREFINED_BODY }), issue(101)]);
  const result = classify(input);
  const { decision } = groupOf(result, 100);
  assert.equal(decision.kind, "needs-refinement");
  assert.equal(decision.eligible, false);
  assert.ok(
    decision.reasons.includes("issue #100 body has no ## Implementation notes section"),
    decision.reasons.join("; "),
  );
  assert.equal(result.selected.rootIssueNumber, 101);
});

test("a Todo root with a missing or blank body is needs-refinement", () => {
  for (const body of [null, "", "   \n"]) {
    const input = withIssues([item(100, "Todo")], [issue(100, { body })]);
    const { decision } = groupOf(classify(input), 100);
    assert.equal(decision.kind, "needs-refinement");
    assert.deepEqual(decision.reasons, ["issue #100 has no refined body"]);
  }
});

test("a Todo root whose acceptance ids disagree with its checkboxes is needs-refinement and names both ids", () => {
  const drifted = REFINED_BODY.replace("- [ ] AC-5 ", "- [ ] AC-6 ");
  assert.notEqual(drifted, REFINED_BODY);
  const { decision } = groupOf(classify(withIssues([item(100, "Todo")], [issue(100, { body: drifted })])), 100);
  assert.equal(decision.kind, "needs-refinement");
  assert.deepEqual(decision.reasons, [
    "issue #100 AC-6 acceptance criterion has no acceptance-evidence entry",
    "issue #100 acceptance-evidence entry AC-5 has no Acceptance criteria checkbox",
  ]);
});

test("only a Todo root is checked for refinement: a Backlog root and a child body are not", () => {
  const backlog = withIssues([item(100, "Backlog")], [issue(100, { body: UNREFINED_BODY })]);
  assert.equal(groupOf(classify(backlog), 100).decision.kind, "eligible");
  const child = withIssues(
    [item(517, "Todo"), item(518, "Todo", { parent: ref(517) })],
    [issue(517, { children: [ref(518)] }), issue(518, { parent: ref(517), body: UNREFINED_BODY })],
  );
  assert.equal(classify(child).selected.rootIssueNumber, 517);
});

test("an open blocker is reported before a missing refinement", () => {
  const input = withIssues([item(100, "Todo")], [issue(100, { body: UNREFINED_BODY, blockedBy: [OPEN_BLOCKER] })]);
  assert.equal(groupOf(classify(input), 100).decision.kind, "hold");
});

test("a refined Todo root with a refine request is needs-refinement, names the reason, and the next group is selected", () => {
  const input = withIssues([item(100, "Todo"), item(101, "Todo")], [issue(100, { comments: REQUEST }), issue(101)]);
  const result = classify(input);
  const { decision } = groupOf(result, 100);
  assert.equal(decision.kind, "needs-refinement");
  assert.equal(decision.eligible, false);
  assert.deepEqual(decision.reasons, [REQUEST_REASON]);
  assert.equal(result.selected.rootIssueNumber, 101);
});

test("a refine request by a commenter without write standing, or quoted in another comment, holds nothing", () => {
  const commentSets = [
    [{ ...REQUEST[0], author_association: "CONTRIBUTOR" }],
    [{ id: 1, body: `Quoted:\n\n${REQUEST[0].body}`, author_association: "OWNER" }],
  ];
  for (const comments of commentSets) {
    const input = withIssues([item(100, "Todo")], [issue(100, { comments })]);
    assert.equal(classify(input).selected.rootIssueNumber, 100);
  }
});

test("a Backlog root with a refine request stays eligible", () => {
  const input = withIssues([item(100, "Backlog")], [issue(100, { comments: REQUEST })]);
  assert.equal(groupOf(classify(input), 100).decision.kind, "eligible");
});

test("an open blocker holds a requested root first, and once it closes the request sends it to refinement", () => {
  const held = withIssues([item(100, "Todo")], [issue(100, { comments: REQUEST, blockedBy: [OPEN_BLOCKER] })]);
  const heldDecision = groupOf(classify(held), 100).decision;
  assert.equal(heldDecision.kind, "hold");
  assert.deepEqual(heldDecision.reasons, ["issue #100 is blocked by TychoHenzen/dod-guard#250"]);
  const closedBlocker = { ...OPEN_BLOCKER, state: "closed" };
  const released = withIssues([item(100, "Todo")], [issue(100, { comments: REQUEST, blockedBy: [closedBlocker] })]);
  const releasedDecision = groupOf(classify(released), 100).decision;
  assert.equal(releasedDecision.kind, "needs-refinement");
  assert.deepEqual(releasedDecision.reasons, [REQUEST_REASON]);
});

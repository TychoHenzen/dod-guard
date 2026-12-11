import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeGitHubHierarchy } from "./lib/issue-hierarchy.mjs";

const CHILD = { body: "Child details", number: 8, state: "OPEN", title: "Child", url: "https://example.test/8" };
const PARENT = { body: "## Acceptance criteria\n- [ ] Parent result\n", number: 7, title: "Parent" };
const BAD_SUB_ISSUES = [
  [{ nodes: [null] }, /expects one issue object .+; got the sub-issue at index 0 as a JSON null$/],
  [
    { nodes: [CHILD, { id: "x" }] },
    /expects one issue object .+; got the sub-issue at index 1 as an object with keys id$/,
  ],
  [
    [{ ...CHILD, number: "8" }],
    /expects one issue object .+; got the sub-issue at index 0 as an object with keys body/,
  ],
  [{ nodes: null }, /expects one issue object .+; got subIssues as an object with keys nodes$/],
  [{ totalCount: 1 }, /expects one issue object .+; got subIssues as an object with keys totalCount$/],
  ["8", /expects one issue object .+; got subIssues as a JSON string$/],
];

test("a null sub-issue, one with no numeric number or a sub-issue count is not an issue object", () => {
  for (const [subIssues, message] of BAD_SUB_ISSUES) {
    assert.throws(() => normalizeGitHubHierarchy({ ...PARENT, subIssues }), { name: "IssueShapeError", message });
  }
});

test("sub-issues given as a plain list normalize like sub-issues under nodes", () => {
  const fromList = normalizeGitHubHierarchy({ ...PARENT, subIssues: [CHILD] });
  const fromNodes = normalizeGitHubHierarchy({ ...PARENT, subIssues: { nodes: [CHILD] } });
  assert.deepEqual(fromList.workItems, [CHILD]);
  assert.deepEqual(fromNodes, fromList);
});

test("absent or null sub-issues normalize to no work items", () => {
  for (const subIssues of [undefined, null, [], { nodes: [] }]) {
    assert.deepEqual(normalizeGitHubHierarchy({ ...PARENT, subIssues }).workItems, []);
  }
});

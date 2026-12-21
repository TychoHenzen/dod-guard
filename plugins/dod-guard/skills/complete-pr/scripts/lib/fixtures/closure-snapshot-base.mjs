// The base Project item pages of the closure snapshot tests: an epic with two
// sub-issues, one of them closed and delivered, and the values they hold.
import { FOREIGN, issueContent, projectItem, pull } from "./rest-shapes.mjs";

const HEAD = { 21: "a1".repeat(20), 22: "a2".repeat(20), 23: "a3".repeat(20) };
const MERGE = { 21: "b1".repeat(20), 22: "b2".repeat(20), 23: "b3".repeat(20) };
const EPIC_BODY =
  "## Acceptance criteria\n\n" +
  "- [ ] Sub-issue #11 delivers the rule\n" +
  "- [ ] Sub-issue #12 documents it\n";
const COMMENT_BODY = "Handoff note that quotes no completion record.";
const CHECKS = [
  { bucket: "pass", name: "build-test", state: "SUCCESS" },
  { bucket: "pass", name: "lint", state: "SUCCESS" },
];

// Two --slurp pages in Project order. PVTI_f11 is a foreign issue whose number
// matches target issue #11. PVTI_t12 also links a foreign pull request: the
// item keeps that link, but the snapshot never lists it as a pull request
// record of the target repository.
function firstValuePage() {
  return [
    projectItem({
      nodeId: "PVTI_t10",
      databaseId: 1010,
      content: issueContent(10, {
        body: EPIC_BODY,
        subIssues: 2,
        comments: 1,
      }),
    }),
    projectItem({
      nodeId: "PVTI_f11",
      databaseId: 1011,
      content: issueContent(11, { repo: FOREIGN }),
    }),
  ];
}

function closedSubIssueItem() {
  return projectItem({
    nodeId: "PVTI_t11",
    databaseId: 1111,
    content: issueContent(11, {
      state: "closed",
      stateReason: "completed",
      parent: 10,
    }),
    status: "Done",
    parent: 10,
    linked: [pull(21, { sha: HEAD[21], mergeCommit: MERGE[21] })],
  });
}

function openSubIssueItem() {
  return projectItem({
    nodeId: "PVTI_t12",
    databaseId: 1112,
    content: issueContent(12, { parent: 10 }),
    status: "Todo",
    parent: 10,
    linked: [
      pull(23, { sha: HEAD[23], mergeCommit: MERGE[23] }),
      // An open pull request carries the test-merge commit GitHub reports
      // for it, with merged_at still null.
      {
        ...pull(22, { sha: HEAD[22], state: "open", merged: false }),
        merge_commit_sha: MERGE[22],
      },
      pull(77, {
        repo: FOREIGN,
        sha: "d7".repeat(20),
        state: "open",
        merged: false,
      }),
    ],
  });
}

function valuePages() {
  return [firstValuePage(), [closedSubIssueItem(), openSubIssueItem()]];
}

export { CHECKS, COMMENT_BODY, EPIC_BODY, HEAD, MERGE, valuePages };

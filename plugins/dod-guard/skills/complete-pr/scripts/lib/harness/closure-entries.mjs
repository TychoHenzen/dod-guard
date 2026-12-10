// The Project items, issues, pull requests and completion records that closure snapshots are built from.
import { renderCompletionRecord } from "../closure-records.mjs";
import { DELIVERIES, FOREIGN_REPOSITORY, REPOSITORY } from "./closure-deliveries.mjs";

// A Project item of the target repository. Its parent and linked pull requests are
// references, each naming its repository, as the closure snapshot carries them.
function item(number, status, { parent = null, linked = [] } = {}) {
  return {
    id: `PVTI_${number}`,
    content: { number, repository: REPOSITORY },
    fields: [
      { name: "Status", value: { name: status } },
      { name: "Repository", value: REPOSITORY },
      { name: "Parent issue", value: parent === null ? null : { repository: REPOSITORY, number: parent } },
      { name: "Linked pull requests", value: linked.map((number) => ({ number, repository: REPOSITORY })) },
    ],
  };
}

// A Project item of another repository whose number may match a target record's. Its id is
// distinct, so a write that touches it can be traced back to the foreign record.
function foreignItem(number, status, { repository = FOREIGN_REPOSITORY, parent = null, linked = [] } = {}) {
  return {
    id: `PVTI_foreign_${number}`,
    content: { number, repository },
    fields: [
      { name: "Status", value: { name: status } },
      { name: "Repository", value: repository },
      { name: "Parent issue", value: parent === null ? null : { repository, number: parent } },
      { name: "Linked pull requests", value: linked.map((pullNumber) => ({ number: pullNumber, repository })) },
    ],
  };
}

// An issue of the target repository unless `repository` says otherwise. Its parent and children
// are references naming the target repository.
function issue(
  number,
  { state = "open", repository = REPOSITORY, parent = null, children = [], body = "", comments = [] } = {},
) {
  return {
    number,
    repository,
    state,
    title: `Issue ${number}`,
    parent: parent === null ? null : { repository: REPOSITORY, number: parent },
    children: children.map((child) => ({ repository: REPOSITORY, number: child })),
    body,
    comments,
  };
}

function pull(root, { checks = "pass", base = "master", repository = REPOSITORY } = {}) {
  const delivery = DELIVERIES[root];
  return {
    number: delivery.pull,
    repository,
    state: "closed",
    mergedAt: "2026-10-08T17:13:52Z",
    head: { repository: REPOSITORY, ref: delivery.ref, sha: delivery.head },
    base: { ref: base, sha: "base0000000000000000000000000000000000000" },
    mergeCommit: { oid: delivery.merge },
    requiredChecks: [{ name: "build-test", bucket: checks }],
  };
}

function completionComment(root, overrides = {}) {
  const delivery = DELIVERIES[root];
  const fields = {
    pullRequest: delivery.pull,
    mergeCommit: delivery.merge,
    trustedHeadSha: delivery.head,
    requiredChecks: "pass",
    pendingRows: [],
    ...overrides,
  };
  return { id: Number(`${root}01`), body: renderCompletionRecord(fields) };
}

export { completionComment, foreignItem, issue, item, pull };

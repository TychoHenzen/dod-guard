import { markdownSection } from "../../../../lib/acceptance-criteria.mjs";
import { requireIssueObject, subIssueNodes } from "./issue-shape.mjs";

function workItem(child) {
  return {
    body: child.body ?? "",
    number: child.number,
    state: child.state,
    title: child.title,
    url: child.url,
  };
}

function normalizeGitHubHierarchy(issue) {
  requireIssueObject(issue);
  const body = issue.body ?? "";
  return {
    acceptanceCriteria: markdownSection(body, "Acceptance criteria").trim(),
    body,
    number: issue.number,
    state: issue.state,
    title: issue.title,
    url: issue.url,
    workItems: subIssueNodes(issue.subIssues).map(workItem),
  };
}

export { normalizeGitHubHierarchy };

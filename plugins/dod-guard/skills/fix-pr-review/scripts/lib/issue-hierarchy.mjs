import { markdownSection } from "../../../../lib/acceptance-criteria.mjs";

const ISSUE_SHAPE = [
  'one issue object with a numeric "number",',
  'such as {"number": 33, "title": "...", "body": "...", "subIssues": {"nodes": []}}',
].join(" ");
const BODY_TYPES = new Set(["undefined", "string"]);

class IssueShapeError extends Error {
  constructor(message) {
    super(message);
    this.name = "IssueShapeError";
  }
}

function isPlainObject(input) {
  return input !== null && typeof input === "object" && !Array.isArray(input);
}

function jsonType(input) {
  if (input === null) {
    return "null";
  }
  if (Array.isArray(input)) {
    return "array";
  }
  return typeof input;
}

function inputShape(input) {
  if (!isPlainObject(input)) {
    return `a JSON ${jsonType(input)}`;
  }
  if (input.data !== undefined) {
    return "a whole GraphQL response; pass its data.repository.issue";
  }
  return `an object with keys ${Object.keys(input).join(", ") || "(none)"}`;
}

function hasIssueFields(input) {
  return Number.isInteger(input.number) && (input.body === null || BODY_TYPES.has(typeof input.body));
}

// A wrong shape would normalize to an empty body and no acceptance criteria,
// and fix-pr-review would then check findings against an empty contract.
function requireIssueObject(input) {
  if (!(isPlainObject(input) && hasIssueFields(input))) {
    throw new IssueShapeError(`normalize-github-hierarchy expects ${ISSUE_SHAPE}; got ${inputShape(input)}`);
  }
}

function workItem(child) {
  return {
    body: child.body ?? "",
    number: child.number,
    state: child.state,
    title: child.title,
    url: child.url,
  };
}

function subIssues(issue) {
  return issue.subIssues?.nodes ?? issue.subIssues ?? [];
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
    workItems: subIssues(issue).map(workItem),
  };
}

export { IssueShapeError, normalizeGitHubHierarchy };

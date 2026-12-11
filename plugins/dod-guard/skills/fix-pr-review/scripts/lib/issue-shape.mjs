const ISSUE_SHAPE = [
  'one issue object with a numeric "number", whose subIssues, if any, are such objects in a list or under "nodes",',
  'such as {"number": 33, "title": "...", "body": "...", "subIssues": {"nodes": []}}',
].join(" ");
const BODY_TYPES = new Set(["undefined", "string"]);
const NOT_FOUND = -1;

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

function describeValue(value) {
  if (!isPlainObject(value)) {
    return `a JSON ${jsonType(value)}`;
  }
  return `an object with keys ${Object.keys(value).join(", ") || "(none)"}`;
}

function inputShape(input) {
  if (isPlainObject(input) && input.data !== undefined) {
    return "a whole GraphQL response; pass its data.repository.issue";
  }
  return describeValue(input);
}

function isIssueObject(input) {
  return (
    isPlainObject(input) && Number.isInteger(input.number) && (input.body === null || BODY_TYPES.has(typeof input.body))
  );
}

// A GraphQL read nests sub-issues under "nodes" and a REST or MCP read lists
// them plainly. Any other shape returns null so the caller can name it.
function subIssueNodes(subIssues) {
  if (subIssues === undefined || subIssues === null) {
    return [];
  }
  if (Array.isArray(subIssues)) {
    return subIssues;
  }
  if (Array.isArray(subIssues.nodes)) {
    return subIssues.nodes;
  }
  return null;
}

function shapeError(got) {
  return new IssueShapeError(`normalize-github-hierarchy expects ${ISSUE_SHAPE}; got ${got}`);
}

// A wrong shape would normalize to an empty body and no acceptance criteria,
// and fix-pr-review would then check findings against an empty contract. A
// sub-issue with no number would drop out of that contract the same way.
function requireIssueObject(input) {
  if (!isIssueObject(input)) {
    throw shapeError(inputShape(input));
  }
  const children = subIssueNodes(input.subIssues);
  if (children === null) {
    throw shapeError(`subIssues as ${describeValue(input.subIssues)}`);
  }
  const badChild = children.findIndex((child) => !isIssueObject(child));
  if (badChild !== NOT_FOUND) {
    throw shapeError(`the sub-issue at index ${badChild} as ${describeValue(children[badChild])}`);
  }
}

export { IssueShapeError, requireIssueObject, subIssueNodes };

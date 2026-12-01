// The one documented GraphQL write for setup-repository's Status options.
// REST ProjectsV2 fields can list, get and add a field but never change one.

const WORKFLOW_STATUSES = Object.freeze([
  Object.freeze({ name: "Backlog", color: "GRAY", description: "Captured, not yet refined" }),
  Object.freeze({ name: "Todo", color: "BLUE", description: "Refined and ready to implement" }),
  Object.freeze({ name: "In Progress", color: "YELLOW", description: "Being implemented" }),
  Object.freeze({ name: "Done", color: "GREEN", description: "Merged" }),
]);

// The mutation replaces the whole list, so a write sends all four and each kept option carries its id.
const STATUS_OPTIONS_MUTATION = [
  "mutation($fieldId: ID!, $options: [ProjectV2SingleSelectFieldOptionInput!]) {",
  "updateProjectV2Field(input: { fieldId: $fieldId, singleSelectOptions: $options }) {",
  "projectV2Field { ... on ProjectV2SingleSelectField { id } }",
  "} }",
].join(" ");

const WRITE_ARGS = Object.freeze(["api", "graphql", "--input", "-"]);
const STATUS_FIELD_ID = /^PVTSSF_[\w-]+$/u;
const OPTION_KEYS = new Set(["id", "name", "color", "description"]);

function statusOptionsWriteRequest(fieldId, options) {
  return {
    args: [...WRITE_ARGS],
    input: JSON.stringify({ query: STATUS_OPTIONS_MUTATION, variables: { fieldId, options } }),
  };
}

function hasWriteArgs(args) {
  return (
    Array.isArray(args) && args.length === WRITE_ARGS.length && WRITE_ARGS.every((arg, index) => args[index] === arg)
  );
}

function bodyOf(input) {
  if (typeof input !== "string") return null;
  try {
    return JSON.parse(input);
  } catch {
    return null;
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isExactBody(value, keys) {
  if (!isPlainObject(value)) return false;
  const present = Object.keys(value);
  return present.length === keys.length && keys.every((key) => present.includes(key));
}

function isKeptId(option) {
  return !("id" in option) || (typeof option.id === "string" && option.id.length > 0);
}

function matchesStatus(option, status) {
  return option.name === status.name && option.color === status.color && option.description === status.description;
}

function isWorkflowOption(option, index) {
  if (!(isPlainObject(option) && Object.keys(option).every((key) => OPTION_KEYS.has(key)))) return false;
  return matchesStatus(option, WORKFLOW_STATUSES[index]) && isKeptId(option);
}

function isWorkflowOptionList(options) {
  return Array.isArray(options) && options.length === WORKFLOW_STATUSES.length && options.every(isWorkflowOption);
}

function writeVariables(variables) {
  return (
    isExactBody(variables, ["fieldId", "options"]) &&
    typeof variables.fieldId === "string" &&
    STATUS_FIELD_ID.test(variables.fieldId) &&
    isWorkflowOptionList(variables.options)
  );
}

function isStatusOptionsWrite(request) {
  if (!(request && hasWriteArgs(request.args))) return false;
  const body = bodyOf(request.input);
  return (
    isExactBody(body, ["query", "variables"]) &&
    body.query === STATUS_OPTIONS_MUTATION &&
    writeVariables(body.variables)
  );
}

export { isStatusOptionsWrite, STATUS_OPTIONS_MUTATION, statusOptionsWriteRequest, WORKFLOW_STATUSES };

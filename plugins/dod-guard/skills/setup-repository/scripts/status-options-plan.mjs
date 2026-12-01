// Decides whether a Project's Status options are refused, kept, or written.
// Pure: the command reads the Project and its fields, and does the write.
import { WORKFLOW_STATUSES } from "../../../lib/status-options-write.mjs";
import { nameOrNull } from "../../complete-pr/scripts/lib/project-status-fields.mjs";

const normalize = (name) => name.trim().toLowerCase();
const STATUS_KEYS = WORKFLOW_STATUSES.map(({ name }) => normalize(name));

// ASSUMPTION: an org Project is refused because the --list-options reader reads users/ paths only;
// a Project with items or an unknown count is refused because new options could change what its items mean.
function projectRefusal({ ownerLogin, ownerType, itemCount }) {
  if (ownerType !== "User") return `Project owner ${ownerLogin} is not a User (${ownerType})`;
  if (itemCount === 0) return null;
  return `Project has ${itemCount ?? "an unknown number of"} items, so its Status options stay as they are`;
}

function fieldRefusal(matches) {
  if (matches.length !== 1) return `expected one Status field, found ${matches.length}`;
  const [field] = matches;
  if (field.data_type !== "single_select" || !Array.isArray(field.options)) {
    return "the Status field is not a single-select field";
  }
  return null;
}

function optionRefusal(options) {
  const seen = new Set();
  for (const option of options) {
    const name = nameOrNull(option);
    const key = name === null ? null : normalize(name);
    if (!STATUS_KEYS.includes(key)) return `Status option ${name ?? option.id} is not a workflow status`;
    if (seen.has(key)) return `Status option ${name} is a duplicate`;
    seen.add(key);
  }
  return null;
}

function writePlan(field) {
  const idByKey = new Map(field.options.map((option) => [normalize(nameOrNull(option)), String(option.id)]));
  const options = WORKFLOW_STATUSES.map((row) => {
    const id = idByKey.get(normalize(row.name));
    return id === undefined ? { ...row } : { id, ...row };
  });
  const keptIds = field.options.map((option) => String(option.id));
  const action = keptIds.length === WORKFLOW_STATUSES.length ? "keep" : "write";
  return { action, fieldId: field.node_id, keptIds, options };
}

function planStatusOptions(project, fields) {
  const matches = fields.filter((field) => normalize(String(field.name ?? "")) === "status");
  const reason = projectRefusal(project) ?? fieldRefusal(matches) ?? optionRefusal(matches[0].options);
  return reason === null ? writePlan(matches[0]) : { action: "refuse", reason };
}

function statusProblems(readOptions) {
  return WORKFLOW_STATUSES.flatMap(({ name }) => {
    const key = normalize(name);
    const found = readOptions.filter((option) => normalize(nameOrNull(option) ?? "") === key).length;
    return found === 1 ? [] : [`expected one ${name} option, found ${found}`];
  });
}

function readbackProblems(readOptions, keptIds) {
  const problems = statusProblems(readOptions);
  if (readOptions.length !== WORKFLOW_STATUSES.length) {
    problems.push(`expected ${WORKFLOW_STATUSES.length} options, found ${readOptions.length}`);
  }
  const readIds = new Set(readOptions.map((option) => String(option.id)));
  return [...problems, ...keptIds.filter((id) => !readIds.has(id)).map((id) => `kept option ${id} is missing`)];
}

export { planStatusOptions, readbackProblems };

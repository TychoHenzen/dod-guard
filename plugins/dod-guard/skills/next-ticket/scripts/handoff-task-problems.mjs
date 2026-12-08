// The checks the evidence file's tasks list takes. They sit apart from the row checks so each module
// stays under the file-length limit. Each check returns one message per problem.

import { isPlainObject, isText } from "../../../lib/handoff-values.mjs";
import { foreignFieldProblems } from "./handoff-evidence-problems.mjs";

const TASK_FIELDS = new Set(["id", "commit", "result"]);
// ASSUMPTION: a task proven by remote state alone has no commit, so it writes
// "none" and its result names the state; any other commit is a git sha.
const COMMIT = /^(?:[0-9a-f]{7,40}|none)$/u;
// Fields an older handoff line held that the evidence file no longer takes, with the reason.
const RETIRED_TASK_FIELDS = Object.freeze({ files: "the commit names its files" });

function taskEntryProblems(entry) {
  const problems = foreignFieldProblems(`task ${entry.id}`, entry, {
    allowed: TASK_FIELDS,
    retired: RETIRED_TASK_FIELDS,
  });
  if (!COMMIT.test(String(entry.commit ?? ""))) {
    problems.push(`task ${entry.id} entry commit must be a git sha of 7 to 40 hex digits, or none`);
  }
  if (!isText(entry.result)) {
    problems.push(`task ${entry.id} entry needs a result`);
  }
  return problems;
}

// One message per extra copy, so an id that appears three times is named twice.
function duplicateIdProblems(entryIds) {
  const seen = new Set();
  const problems = [];
  for (const id of entryIds) {
    if (seen.has(id)) {
      problems.push(`task entry ${id} appears more than once`);
    }
    seen.add(id);
  }
  return problems;
}

function taskProblems(planned, entries) {
  const plannedIds = new Set(planned.map((task) => task.id));
  const entryIds = entries.map((entry) => entry?.id);
  return [
    ...planned.filter((task) => !entryIds.includes(task.id)).map((task) => `task ${task.id} has no evidence entry`),
    ...entryIds.filter((id) => !plannedIds.has(id)).map((id) => `task entry ${id} matches no planned task`),
    ...duplicateIdProblems(entryIds.filter((id) => plannedIds.has(id))),
    ...entries.filter((entry) => isPlainObject(entry) && plannedIds.has(entry.id)).flatMap(taskEntryProblems),
  ];
}

export { taskProblems };

// The size limits of the one `## Implementation handoff` comment. That comment
// holds three records: the task lines and acceptance matrix that next-ticket
// builds, the `## Preflight checkpoint` that submit-draft-pr writes, and the
// `## Conflict triage` that complete-pr appends. Every part that can vary has a
// limit, here or for the triage record in lib/triage-limits.mjs, so the largest
// comment the format allows is known, and
// skills/next-ticket/scripts/handoff-cap.test.mjs builds that comment and
// checks it fits CAPS.handoff.
// Counts and ids come from the issue body, so the refinement proof applies them
// before any work starts. Lines are written during the work, so the writer of
// each one refuses a longer one and asks for it shorter, never cut.

// ASSUMPTION: set on 2026-11-27 from 15 handoffs that handoff-build.mjs printed
// (tasks at most 10, rows at most 14, ids at most 7 characters, checkpoints at
// most 2740 characters) and one conflict triage (4 answers, 7 checks).
const HANDOFF_LIMITS = Object.freeze({
  // Planned tasks in the issue body's task list, one handoff line each.
  tasks: 12,
  // Planned rows in the issue body's planned acceptance matrix.
  rows: 16,
  // A task id, row id or row contract (acceptance criterion id).
  id: 16,
  // ASSUMPTION: a task line is its id, commit and a one- or two-sentence
  // result of about 250 characters. Measured results had a median of 281; the
  // first task's line also carries the start-state values.
  taskLine: 280,
  // ASSUMPTION: a matrix row as JSON is its id, criterion id, status and a one-
  // or two-sentence observation of about 220 characters. Measured observations
  // had a median of 179 and a 90th percentile of 628.
  rowLine: 280,
  // The whole `## Preflight checkpoint` section, heading included. The rows
  // are one per required check, so this holds about eleven of them.
  checkpoint: 3000,
  // ASSUMPTION: all the pending exact-head CI entries of the remainder line
  // together. Set on 2026-12-08 from 18 issue bodies, 17 of whose pending lines
  // had at most 299 characters; the other was a paragraph of 1158.
  pendingCi: 1000,
});

// Returns null when text fits, else a sentence naming its size and the limit.
function lineProblem(label, text, limit) {
  const { length } = String(text);
  if (length <= limit) {
    return null;
  }
  return `${label} is ${length} characters, over the ${limit}-character limit; write it shorter, do not cut it off`;
}

function countProblem(label, items, limit) {
  if (!Array.isArray(items) || items.length <= limit) {
    return null;
  }
  return `${label} has ${items.length} entries, over the ${limit} the handoff holds; split the PBI`;
}

function idProblems(label, entries, field) {
  if (!Array.isArray(entries)) {
    return [];
  }
  return entries
    .map((entry) => entry?.[field])
    .filter((id) => typeof id === "string" && id.length > HANDOFF_LIMITS.id)
    .map((id) => `${label} ${field} ${id} is longer than ${HANDOFF_LIMITS.id} characters`);
}

// Measured as the remainder line joins them.
function pendingCiProblem(entries = []) {
  const label = "the Pending exact-head CI text under ## Verification";
  return lineProblem(label, entries.join(", "), HANDOFF_LIMITS.pendingCi);
}

// The body-side limits on the parsed issue body records and pending CI
// entries, one message each. The refinement proof and handoff-build.mjs both
// apply them.
function bodyLimitProblems(input, pendingCi) {
  const tasks = input?.tasks;
  const rows = input?.plannedAcceptanceMatrix;
  return [
    countProblem("task-list", tasks, HANDOFF_LIMITS.tasks),
    countProblem("planned-acceptance-matrix", rows, HANDOFF_LIMITS.rows),
    ...idProblems("task", tasks, "id"),
    ...idProblems("planned row", rows, "id"),
    ...idProblems("planned row", rows, "contract"),
    pendingCiProblem(pendingCi),
  ].filter(Boolean);
}

export { bodyLimitProblems, HANDOFF_LIMITS, lineProblem };

// Renders the handoff comment once build() in handoff-comment.mjs has checked the records. It is split
// from that file to keep each one under the quality scan's file length limit. A previous handoff's
// carried sections end the text, so a rebuild never drops them. Copied checkpoint rows can still
// name an old head, so the remainder line then calls the checkpoint stale: "none" there would claim the
// new head is proven. For the same reason it ends with each check the issue body lists as pending
// exact-head CI.

import { capProblem } from "../../../lib/github-text.mjs";
import { HANDOFF_LIMITS, lineProblem } from "../../../lib/handoff-limits.mjs";
import { OBSERVED_OPTIONAL_FIELDS, presentFields } from "../../../lib/handoff-values.mjs";
import { matrixReason } from "../../../lib/matrix-row-normalize.mjs";
import { readPreflightCheckpoint, staleCheckpointRows } from "../../../lib/preflight-checkpoint.mjs";
import { carryRecord } from "./handoff-carry.mjs";
import { commentText, staleCheckpointNote, taskLine } from "./handoff-comment-text.mjs";

// An optional field is copied from the entry as it is, except the two derived here: the reason may
// come from the planned row, and the carry is cut to what the comment holds.
function matrixRow(row, entry) {
  const values = { ...entry };
  const reason = matrixReason(row, entry);
  if (reason !== null) {
    values.reason = reason;
  }
  if (Object.hasOwn(entry, "carryForward")) {
    values.carryForward = carryRecord(entry);
  }
  const { id, contract } = row;
  const observed = { id, contract, status: entry.status, observed: entry.observed };
  return { ...observed, ...presentFields(values, OBSERVED_OPTIONAL_FIELDS) };
}

function sizeProblems(lines, tasks, rows) {
  const taskSizes = lines.map((line, at) => lineProblem(`task ${tasks[at].id} line`, line, HANDOFF_LIMITS.taskLine));
  const rowSizes = rows.map((row) => lineProblem(`matrix row ${row.id}`, JSON.stringify(row), HANDOFF_LIMITS.rowLine));
  return [...taskSizes, ...rowSizes].filter(Boolean);
}

function checkpointNotes(previousHandoff, headSha) {
  const { rows = [] } = readPreflightCheckpoint(previousHandoff);
  const stale = staleCheckpointRows(rows, headSha);
  if (stale.length === 0) {
    return [];
  }
  return [staleCheckpointNote(stale.length)];
}

// Sizes are checked here because only the rendered lines have a length to check.
function render({ input, evidence, headSha, carried, previousHandoff, pendingCi }) {
  const rows = input.plannedAcceptanceMatrix.map((row) => matrixRow(row, evidence.rows[row.id]));
  const entries = new Map(evidence.tasks.map((entry) => [entry.id, entry]));
  const lines = input.tasks.map((task) => taskLine(task, entries.get(task.id)));
  const sizes = sizeProblems(lines, input.tasks, rows);
  if (sizes.length > 0) {
    return { errors: sizes };
  }
  const notes = [...checkpointNotes(previousHandoff, headSha), ...pendingCi];
  const text = `${commentText({ lines, rows, headSha, notes })}${carried.text}`;
  const cap = capProblem("handoff", text, "the handoff comment");
  if (cap !== null) {
    return { errors: [cap] };
  }
  return { text };
}

export { render };

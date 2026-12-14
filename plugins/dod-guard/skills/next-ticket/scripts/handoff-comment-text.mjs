// Text of the implementation handoff comment for handoff-comment-render.mjs: one line per task and the
// acceptance matrix block with its remainder line. Each task line names its task by id and each row
// names its planned row and criterion by id; the issue body above the comment holds the rest (the
// task's slice and evidence ids, the row's path, proof, expected and evidence ids), and the commit
// names the files. Nothing the body or git already holds is copied here. The remainder line also
// takes the caller's notes, because work can stay open while every row is settled.
import { HANDOFF_HEADING } from "../../../lib/comment-rules.mjs";

// A row whose status is one of these needs no remainder entry.
const SETTLED = new Set(["pass", "inapplicable"]);

function oneLine(text) {
  return String(text).replace(/\s+/gu, " ").trim();
}

function taskLine(task, entry) {
  return `- ${task.id}: commit ${entry.commit}. ${oneLine(entry.result)}`;
}

// The rows between the brackets of a JSON array, one compact row per line: a reader parses the whole
// block, a person reads it row by row, and no indentation counts against the comment's size limits.
// collapse-context-runs.mjs prints the preflight checkpoint rows this way too.
function jsonRowLines(rows) {
  return rows.map((row) => JSON.stringify(row)).join(",\n");
}

function matrixBlock(rows, headSha) {
  return `{"headSha":${JSON.stringify(headSha)},"rows":[\n${jsonRowLines(rows)}\n]}`;
}

function staleCheckpointNote(count) {
  return `preflight checkpoint is stale (rows bound to another head: ${count})`;
}

function remainderText(rows, notes) {
  const open = rows.filter((row) => !SETTLED.has(row.status)).map((row) => row.id);
  const entries = [...open, ...notes];
  if (entries.length === 0) {
    return "none";
  }
  return entries.join(", ");
}

function commentText({ lines, rows, headSha, notes = [] }) {
  return (
    `${HANDOFF_HEADING}\n\n` +
    `${lines.join("\n")}\n` +
    "\n## Acceptance matrix\n\n```json\n" +
    `${matrixBlock(rows, headSha)}\n` +
    "```\n\n" +
    `Remainder: ${remainderText(rows, notes)}\n`
  );
}

export { commentText, jsonRowLines, staleCheckpointNote, taskLine };

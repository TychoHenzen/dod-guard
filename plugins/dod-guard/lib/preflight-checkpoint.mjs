// Reads the `## Preflight checkpoint` record of a next-ticket implementation
// handoff. The record is one JSON array of required-context rows in a fenced
// json block under the heading, the same shape as the acceptance matrix, with
// the base record as labeled prose lines above the block. Every function is
// pure; fetching the handoff comment belongs to the callers.
import { lines, markdownSection, markedLines } from "./acceptance-criteria.mjs";
import { handoffSection } from "./handoff-section.mjs";
import { isPlainObject } from "./handoff-values.mjs";
import { jsonBlock } from "./record-readers.mjs";

const CHECKPOINT_HEADING = "## Preflight checkpoint";
// A "present" or "skipped" row is the only state that lets a context pass, so
// every other known state is a named remainder rather than a silent pass.
const PASSING_STATES = new Set(["present", "skipped"]);
const KNOWN_STATES = new Set(["present", "pending", "failed", "skipped", "unavailable"]);

// Returns { absent: true } when the handoff has no record, { rows } with the
// rows, else { error } naming what is wrong.
function readPreflightCheckpoint(text) {
  const { count } = handoffSection(text, CHECKPOINT_HEADING);
  if (count === 0) {
    return { absent: true };
  }
  // A second heading would be a second record, and the proof would read only the
  // first, so two headings are refused instead of one being silently ignored.
  if (count > 1) {
    return { error: `handoff has more than one ${CHECKPOINT_HEADING} section` };
  }
  const block = jsonBlock(markdownSection(lines(text), "Preflight checkpoint"));
  if (block.error) {
    return { error: `preflight checkpoint ${block.error}` };
  }
  if (!Array.isArray(block.value)) {
    return { error: "preflight checkpoint is not a JSON array" };
  }
  return { rows: block.value };
}

// Returns { absent: true } when the handoff has no record, { error } for a record the reader refuses,
// else { section } with the section's text as lib/handoff-section.mjs cuts it. handoff-build copies it.
function checkpointSection(text) {
  const read = readPreflightCheckpoint(text);
  if (read.rows === undefined) {
    return read;
  }
  return { section: handoffSection(text, CHECKPOINT_HEADING).section };
}

function hasContextName(row) {
  return typeof row.context === "string" && row.context !== "";
}

function isWellFormedRow(row) {
  return isPlainObject(row) && hasContextName(row) && KNOWN_STATES.has(row.state);
}

// The remainder lines and the stale-row list share this test so they cannot disagree.
function isBoundElsewhere(row, headSha) {
  return row.headSha !== headSha;
}

// A well-formed row can produce both a state line and a head line, so each check
// runs on its own.
function contextRemainder(row, headSha) {
  const { context, state, headSha: boundSha } = row;
  const remainder = [];
  if (!PASSING_STATES.has(state)) {
    remainder.push(`required context ${context} is ${state}`);
  }
  if (isBoundElsewhere(row, headSha)) {
    remainder.push(`required context ${context} is bound to ${boundSha ?? "no head"}, expected ${headSha}`);
  }
  return remainder;
}

// Malformed rows are left out because checkpointRemainder already names them as malformed.
function staleCheckpointRows(rows, headSha) {
  return rows.filter((row) => isWellFormedRow(row) && isBoundElsewhere(row, headSha));
}

// The three lines submit-draft-pr writes above the rows, as "- Base ref: master". A line counts only
// with a value, and the base SHA's value must name a commit, so a blank or wordy line stays missing.
const BASE_RECORD = [
  { label: "base ref", value: /\S/ },
  { label: "base SHA", value: /\b[0-9a-f]{7,40}\b/i },
  { label: "mergeability", value: /\S/ },
];
const LABELED_LINE = /^\s*(?:[-*]\s+)?([^:]+?)\s*:\s*(.*)$/;

// The section's lines between its heading and its first fenced line.
function linesAboveBlock(section) {
  const below = markedLines(section).slice(1);
  const fence = below.findIndex((line) => line.fenced);
  if (fence < 0) {
    return below;
  }
  return below.slice(0, fence);
}

// The first value each label has above the block.
function labeledValues(section) {
  const values = new Map();
  for (const { text } of linesAboveBlock(section)) {
    const [, label, value] = LABELED_LINE.exec(text) ?? [];
    const key = label?.toLowerCase();
    if (key !== undefined && !values.has(key)) {
      values.set(key, value);
    }
  }
  return values;
}

// Names each base record line the section lacks, in the order submit-draft-pr writes them.
function baseRecordRemainder(section) {
  const values = labeledValues(section);
  return BASE_RECORD.filter(({ label, value }) => !value.test(values.get(label.toLowerCase()) ?? "")).map(
    ({ label }) => `the ${CHECKPOINT_HEADING} section has no ${label} line above its json block`,
  );
}

// Returns the remainder lines for the rows, in row order.
function checkpointRemainder(rows, headSha) {
  if (rows.length === 0) {
    return ["preflight checkpoint has no required context row"];
  }
  const seen = new Set();
  return rows.flatMap((row, index) => {
    if (!isWellFormedRow(row)) {
      return [`preflight checkpoint row ${index + 1} is malformed`];
    }
    if (seen.has(row.context)) {
      return [`required context ${row.context} appears more than once`];
    }
    seen.add(row.context);
    return contextRemainder(row, headSha);
  });
}

export { baseRecordRemainder, checkpointRemainder, checkpointSection, readPreflightCheckpoint, staleCheckpointRows };

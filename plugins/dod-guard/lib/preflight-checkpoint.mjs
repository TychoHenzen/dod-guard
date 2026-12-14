// Reads the `## Preflight checkpoint` record of a next-ticket implementation
// handoff. The record is one JSON array of required-context rows in a fenced
// json block under the heading, the same shape as the acceptance matrix. Every
// function is pure; fetching the handoff comment belongs to the callers.
import { lines, markdownSection } from "./acceptance-criteria.mjs";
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

// The names a protection read lists, by the rule submit-draft-pr writes the rows by: each
// checks[].context, and the contexts list only when checks is empty. A saved error body such as
// "Branch not protected" names nothing, so it reads as a base branch that requires no checks.
function requiredContexts(protection) {
  const { checks, contexts } = protection ?? {};
  let named = contexts;
  if (Array.isArray(checks) && checks.length > 0) {
    named = checks.map((check) => check?.context);
  }
  if (!Array.isArray(named)) {
    return [];
  }
  return [...new Set(named.filter((name) => typeof name === "string" && name !== ""))];
}

// Rows that are not well-formed objects with a name are left out, because checkpointRemainder
// already names them as malformed and a second line would double-count them.
function rowContexts(rows) {
  return [...new Set(rows.filter((row) => isPlainObject(row) && hasContextName(row)).map((row) => row.context))];
}

// Returns the remainder lines for the rows against the contexts that the base branch's protection
// requires: each required context with no row, then each row the protection does not require.
function requiredContextRemainder(rows, protection) {
  const required = requiredContexts(protection);
  if (required.length === 0) {
    return [
      "the base branch's protection lists no required checks, so the preflight checkpoint has none to be complete against",
    ];
  }
  const recorded = rowContexts(rows);
  return [
    ...required
      .filter((context) => !recorded.includes(context))
      .map((context) => `required context ${context} has no row in the preflight checkpoint`),
    ...recorded
      .filter((context) => !required.includes(context))
      .map((context) => `preflight checkpoint has a row for ${context}, which the base branch does not require`),
  ];
}

export {
  checkpointRemainder,
  checkpointSection,
  readPreflightCheckpoint,
  requiredContextRemainder,
  staleCheckpointRows,
};

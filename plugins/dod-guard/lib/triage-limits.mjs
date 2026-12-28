// The size limits of the `## Conflict triage` record that complete-pr appends to
// the `## Implementation handoff` comment. lib/handoff-limits.mjs limits the
// rest of that comment.
import { lineProblem } from "./handoff-limits.mjs";

// ASSUMPTION: the one real triage had 1 conflict, 1 basis, 4 answers of about
// 230 characters and 7 checks of about 120; these limits ask for each line to
// cite path:line instead of quoting, as the other GitHub texts do.
const TRIAGE_LIMITS = Object.freeze({
  // Conflicted paths one triage judges, one line each. A merge with more stops
  // when it starts, before any work, since git names the paths. A path with a
  // declared generator is not judged, so it is not counted: its generator
  // rebuilds it, and the record gives all of them one line.
  conflicts: 12,
  // One judged path, checked when the merge starts for the same reason.
  path: 160,
  // Distinct bases the judge states, each once.
  bases: 3,
  // Investigator answer lines.
  answers: 4,
  // Verification result lines.
  verification: 5,
  // Any one line of the record: a conflict (a path of at most 160 characters
  // with its class, decision, basis id and question ids), a basis, an answer,
  // a check, or the stop and decision-needed lines.
  line: 240,
});

// A problem names a line by its first characters, enough to find it in the record.
const LINE_NAME_LENGTH = 40;

// One problem for each line over the limit. The record's writer and the handoff rebuild that carries
// the record share it, so both refuse the same lines.
function triageLineProblems(label, lines) {
  return lines
    .map((line) => lineProblem(`${label} "${line.slice(0, LINE_NAME_LENGTH)}"`, line, TRIAGE_LIMITS.line))
    .filter(Boolean);
}

export { TRIAGE_LIMITS, triageLineProblems };

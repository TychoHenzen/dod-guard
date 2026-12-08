// The size limits of the `## Conflict triage` record that complete-pr appends to
// the `## Implementation handoff` comment. lib/handoff-limits.mjs limits the
// rest of that comment.

// ASSUMPTION: the one real triage had 1 conflict, 1 basis, 4 answers of about
// 230 characters and 7 checks of about 120; these limits ask for each line to
// cite path:line instead of quoting, as the other GitHub texts do.
const TRIAGE_LIMITS = Object.freeze({
  // Conflicted paths one triage takes, one line each. A merge with more stops
  // when it starts, before any work, since git names the paths.
  conflicts: 8,
  // One conflicted path, checked when the merge starts for the same reason.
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

export { TRIAGE_LIMITS };

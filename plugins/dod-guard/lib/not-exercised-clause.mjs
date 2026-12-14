// A row's expected result can name several clauses, and the proofs read no
// prose, so they cannot tell that the observed text admits one was never run.
// A clause the work did not exercise is therefore recorded in the optional
// notExercised list, which the proof can see, and a row that records one is
// not pass.
import { isTextList } from "./handoff-values.mjs";

// pass says every clause was observed and inapplicable says none applies, so
// neither can hold an unexercised clause.
const CLAIMING_STATUSES = Object.freeze(["pass", "inapplicable"]);

function notExercisedErrors(row, label) {
  if (row.notExercised === undefined) {
    return [];
  }
  if (!isTextList(row.notExercised)) {
    return [`${label} notExercised must be a non-empty list of clause texts`];
  }
  if (CLAIMING_STATUSES.includes(row.status)) {
    return [
      `${label} records a clause that was not exercised, so its status cannot be ${row.status}; write unverified`,
    ];
  }
  return [];
}

export { notExercisedErrors };

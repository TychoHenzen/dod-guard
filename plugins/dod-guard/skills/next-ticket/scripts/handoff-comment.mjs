// Builds the handoff comment text for handoff-build.mjs. Identity comes from the issue body, never from
// the evidence file, and stays there: each matrix row names its planned row and criterion by id, and the
// proofs join the rest of the row back from the planned matrix (lib/handoff-matrix.mjs). The evidence
// entry owns only what was observed. This module checks the records and the size of a carried
// ## Preflight checkpoint section, and handoff-comment-render.mjs turns them into the text, copying
// that section through and calling its rows stale on the remainder line when they name an old head.
// That line also names the body's pending exact-head CI checks (lib/pending-ci-lines.mjs).
// The comment is short by design: lib/handoff-limits.mjs bounds every part of it, and a comment with
// any part over its limit, or over the handoff cap as a whole, is refused, never cut.

import { bodyLimitProblems, HANDOFF_LIMITS, lineProblem } from "../../../lib/handoff-limits.mjs";
import { parseIssueBodyRecords } from "../../../lib/issue-body-records.mjs";
import { checkpointSection } from "../../../lib/preflight-checkpoint.mjs";
import { carryProblems, refuseCarry } from "./handoff-carry.mjs";
import { render } from "./handoff-comment-render.mjs";
import { rowSetProblems } from "./handoff-evidence-problems.mjs";
import { taskProblems } from "./handoff-task-problems.mjs";

function carriedProblems(carried) {
  if (carried.error) {
    return [carried.error];
  }
  if (!carried.section) {
    return [];
  }
  return [lineProblem("the carried ## Preflight checkpoint", carried.section, HANDOFF_LIMITS.checkpoint)].filter(
    Boolean,
  );
}

// Carry checks read fields the earlier checks validate, so they run only when those pass.
function buildProblems({ input, evidence, headSha, carried, carryCheck, pendingCi }) {
  const planned = input.plannedAcceptanceMatrix;
  const problems = [
    ...bodyLimitProblems(input, pendingCi),
    ...taskProblems(input.tasks, evidence.tasks),
    ...rowSetProblems(planned, evidence.rows),
    ...carriedProblems(carried),
  ];
  if (problems.length > 0) {
    return problems;
  }
  return carryProblems({ planned, rows: evidence.rows, headSha, carryCheck });
}

// Returns { text } when every planned task and row has a well-formed entry, no entry is extra or
// repeated, and every part fits its limit, else { errors } naming each problem, with nothing built.
// A previousHandoff that carries a ## Preflight checkpoint section has it copied unchanged to the
// end of the text; one whose section the reader refuses, or that is over its limit, builds nothing.
function build({ body, evidence, headSha, previousHandoff = "", carryCheck = refuseCarry }) {
  const { input, errors, pendingCi } = parseIssueBodyRecords(body);
  if (errors.length > 0) {
    return { errors };
  }
  const carried = checkpointSection(previousHandoff);
  const problems = buildProblems({ input, evidence, headSha, carried, carryCheck, pendingCi });
  if (problems.length > 0) {
    return { errors: problems };
  }
  return render({ input, evidence, headSha, carried, previousHandoff, pendingCi });
}

export { build };

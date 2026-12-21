// The three proofs behind handoff-proof.mjs, with no file access. Each takes
// { body, handoff, headSha, children, plans, godot, pbiFormat } and returns { outcome, remainder }.
// Only refinement reads plans, the step plans' proxy checks run over the checkout.
// finalization requires the handoff's ## Preflight checkpoint and fails on any
// required context that is not present or skipped at the head, a missing base record line or a mismatch
// with the base branch's protection, and post-push never reads the record. For both, lib/post-push-input.mjs joins the
// handoff's matrix rows to the body's planned rows by id.
import { baseRecordRemainder } from "../../../lib/checkpoint-base-record.mjs";
import { godotWindowRemainder } from "../../../lib/godot-window-rows.mjs";
import { bodyLimitProblems, HANDOFF_LIMITS, lineProblem } from "../../../lib/handoff-limits.mjs";
import { independentTaskRemainder } from "../../../lib/independent-task-remainder.mjs";
import { parseIssueBodyRecords } from "../../../lib/issue-body-records.mjs";
import { pbiFormatRemainder } from "../../../lib/pbi-format-remainder.mjs";
import { misplacedPendingCiRemainder } from "../../../lib/pending-ci-lines.mjs";
import { postPushInput } from "../../../lib/post-push-input.mjs";
import { checkpointRemainder, checkpointSection, readPreflightCheckpoint } from "../../../lib/preflight-checkpoint.mjs";
import { pullRequestCiRowRemainder } from "../../../lib/pull-request-ci-rows.mjs";
import { requiredContextRemainder } from "../../../lib/required-context-rows.mjs";
import { planCoverageRemainder } from "../../../lib/step-plan-coverage.mjs";
import { proxyRemainder } from "../../../lib/step-plan-proxy.mjs";
import { evaluateStructuredFinalization } from "../../complete-pr/scripts/finalization-gate.mjs";
import { evaluateConvergence } from "./structured-workflow-proof.mjs";

function outcomeOf(remainder) {
  return { outcome: remainder.length === 0 ? "verified" : "actionable remainder", remainder };
}

// With no plans file no plan is judged and none is missing. With one, each task of the list needs a plan in it, and
// each plan must pass its own checks.
function planRemainder(tasks, planSet) {
  if (planSet === undefined) {
    return [];
  }
  return [...planCoverageRemainder(tasks, planSet), ...proxyRemainder(planSet.plans)];
}

// Parse errors stop before evaluation, and acceptance-id disagreements join the
// convergence remainder. Requirement-id disagreements, a head stored in a
// lens-ownership entry, an `independent` flag on a task with no linked child and a
// body over the handoff's limits join the remainder in this proof only, and so do
// a row that only a pull request's CI can pass, a pending CI line outside Verification, a Godot row that asks for a
// window and, under --pbi-format, the standards/pbi-format.md check, so post-push and finalization never see them.
function refinementProof({ body, children, planSet, godot = false, pbiFormat = false }) {
  const parsed = parseIssueBodyRecords(body);
  if (parsed.errors.length > 0) return { outcome: "parse error", remainder: parsed.errors };
  const convergence = evaluateConvergence({ ...parsed.input, children });
  return outcomeOf([
    ...parsed.remainder,
    ...parsed.requirementRemainder,
    ...parsed.lensHeadRemainder,
    ...independentTaskRemainder(parsed.input.tasks),
    ...bodyLimitProblems(parsed.input, parsed.pendingCi),
    ...convergence.remainder,
    ...planRemainder(parsed.input.tasks, planSet),
    ...(godot ? godotWindowRemainder(parsed.input.plannedAcceptanceMatrix) : []),
    ...pullRequestCiRowRemainder(parsed.input.plannedAcceptanceMatrix),
    ...misplacedPendingCiRemainder(body),
    ...(pbiFormat ? pbiFormatRemainder(body, parsed.input.records.requirements) : []),
  ]);
}

// finalization alone checks the record. The record is written after the draft PR
// exists, or carried over by a rebuild, so post-push could read rows of an old head.
// Rows without the base record do not say which base they were taken against. The caller reads the protection.
function checkpointProblems({ handoff, headSha, protection }) {
  const read = readPreflightCheckpoint(handoff);
  if (read.absent) return ["handoff has no ## Preflight checkpoint section"];
  if (read.error) return [read.error];
  const { section } = checkpointSection(handoff);
  const size = lineProblem("the ## Preflight checkpoint section", section, HANDOFF_LIMITS.checkpoint);
  const rows = [...checkpointRemainder(read.rows, headSha), ...requiredContextRemainder(read.rows, protection)];
  return [size, ...baseRecordRemainder(section), ...rows].filter(Boolean);
}

function postPushProof(request) {
  const assembled = postPushInput(request);
  if (assembled.failure) {
    return assembled.failure;
  }
  const convergence = evaluateConvergence(assembled.input);
  return outcomeOf([...assembled.parsed.remainder, ...assembled.joinRemainder, ...convergence.remainder]);
}

// finalization is the same proof as post-push minus the planned matrix, plus the
// gate's own head check and the ## Preflight checkpoint; it is the dry run
// complete-pr runs before the helper readies or merges.
function finalizationProof(request) {
  const assembled = postPushInput(request);
  if (assembled.failure) {
    return assembled.failure;
  }
  const result = evaluateStructuredFinalization(assembled.input);
  const remainder = [...assembled.parsed.remainder, ...assembled.joinRemainder, ...result.remainder];
  remainder.push(...checkpointProblems(request));
  if (result.outcome !== "verified" && remainder.length === 0) {
    remainder.push(`finalization gate reported ${result.outcome}`);
  }
  return outcomeOf(remainder);
}

const PROOFS = Object.freeze({
  refinement: refinementProof,
  "post-push": postPushProof,
  finalization: finalizationProof,
});

export { PROOFS };

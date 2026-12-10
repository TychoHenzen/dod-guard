// Stops a structured merge while a check that an issue the pull request closes lists as pending
// exact-head CI has no passing run at the head being merged. Each run is read from GitHub at merge
// time rather than trusted from the description, and a run recorded at an older head is no pass
// here, so a head that moved after the draft needs its run again. complete-pr's skill starts that
// run ("Pending exact-head CI" in skills/complete-pr/SKILL.md); this gate keeps the merge from
// going ahead without it. A run of a head that did not move is read, never repeated.
import { pendingCiChecks } from "../../../../lib/pending-ci-lines.mjs";
import { sameRepository } from "../../../../lib/repository-identity.mjs";
import { stop } from "./completion-error.mjs";
import { errorMessage } from "./gh-runner.mjs";
import { closingReferences } from "./linked-issues.mjs";
import { recordedRuns, runsAtHead } from "./pending-ci-records.mjs";

const STOP_CODE = "pending_ci_not_passed";
// ASSUMPTION: a check names its workflow by file name and asks for a manual run with the word
// "dispatch", as in "ci.yml full=true dispatch on the branch head", because "Pending exact-head CI" in
// skills/submit-draft-pr/SKILL.md dispatches for a line that asks for one. A check that names neither
// takes a passing run of any workflow. GitHub's run carries no dispatch inputs, so full=true goes unread.
const WORKFLOW_FILE = /\b[\w.-]+\.ya?ml\b/u;
const DISPATCH = /\b(?:workflow_)?dispatch/iu;

function recovery(headSha) {
  return [
    `Nothing merged. Run each named check at ${headSha} as "Pending exact-head CI" in`,
    "skills/complete-pr/SKILL.md says, end its description line with the run that passed there,",
    "then run the helper again.",
  ].join(" ");
}

// The same-repository issues the description closes, children included, each read once.
function closedIssueChecks(api, repository, description) {
  const own = closingReferences(description, repository).filter((ref) => sameRepository(ref.repository, repository));
  const numbers = [...new Set(own.map((ref) => ref.number))];
  return [...new Set(numbers.flatMap((number) => pendingCiChecks(api.readIssueBody(number))))];
}

// Why the run is not the kind of run the check asks for, or null: a run of another workflow, or one that
// something other than a dispatch started, such as the pull request's own run of the same file.
function kindProblem(check, run, runId) {
  const workflow = WORKFLOW_FILE.exec(check)?.[0];
  if (workflow !== undefined && run.path?.split("/").at(-1) !== workflow) {
    return `run ${runId} is a run of ${run.path ?? "an unknown workflow"}, not of ${workflow}`;
  }
  if (DISPATCH.test(check) && run.event !== "workflow_dispatch") {
    return `run ${runId} was started by ${run.event ?? "an unknown event"}, not by a workflow_dispatch`;
  }
  return null;
}

function runProblem(api, { check, runId }, headSha) {
  const run = api.readRun(runId);
  if (run?.head_sha !== headSha) {
    return `run ${runId} ran at ${run?.head_sha ?? "an unknown commit"}, not at ${headSha}`;
  }
  const kind = kindProblem(check, run, runId);
  if (kind !== null) {
    return kind;
  }
  if (run.status !== "completed" || run.conclusion !== "success") {
    return `run ${runId} is ${run.conclusion ?? run.status ?? "in an unknown state"}, not success`;
  }
  return null;
}

function checkProblems(api, entry, headSha) {
  const named = (problem) => `"${entry.check}": ${problem}`;
  if (!entry.described) {
    return [named("the description has no Pending exact-head CI line for it")];
  }
  const atHead = runsAtHead(entry.runs, headSha);
  if (atHead.length === 0) {
    return [named(`no run is recorded as passed at ${headSha}`)];
  }
  return atHead
    .map(({ runId }) => runProblem(api, { check: entry.check, runId }, headSha))
    .filter(Boolean)
    .map(named);
}

function pendingCiProblems({ api, repository, merge }) {
  const { headSha, pullNumber } = merge;
  const description = api.readPullBody(pullNumber);
  const checks = closedIssueChecks(api, repository, description);
  return recordedRuns(description, checks).flatMap((entry) => checkProblems(api, entry, headSha));
}

// request: { api, repository, merge: { headSha, pullNumber } }. A failed read stops the same way,
// because a check that cannot be read is not known to have passed.
function requirePendingCiRuns(request) {
  const { headSha, pullNumber } = request.merge;
  let problems;
  try {
    problems = pendingCiProblems(request);
  } catch (error) {
    problems = [`its pending exact-head CI could not be read: ${errorMessage(error)}`];
  }
  if (problems.length > 0) {
    const lead = `Pull request #${pullNumber} has no passing run at ${headSha}`;
    stop(STOP_CODE, `${lead} for a check listed as pending exact-head CI: ${problems.join("; ")}.`, recovery(headSha));
  }
}

export { requirePendingCiRuns };

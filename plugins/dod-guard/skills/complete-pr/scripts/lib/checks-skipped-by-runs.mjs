// Finds the required checks that count as passing only because the given workflow runs skipped them.
import { actionsRunId } from "./actions-run-link.mjs";
import { normalizeRequiredChecks } from "./check-normalization.mjs";
import { isSkipped } from "./check-run-settlement.mjs";
import { readRequiredCheckEvidence } from "./required-checks.mjs";

function isPassingSkip(check) {
  return check.bucket === "pass" && check.state === "SKIPPED";
}

// A check counts when it has skips on the head and every one of them came from a run in runIds. A skip
// from any other run, such as a pull_request run, is the workflow's own choice and keeps the check passing.
function skippedOnlyByRuns(name, { checkRuns, headSha, runIds }) {
  const skips = checkRuns.filter((run) => run.name === name && run.head_sha === headSha && isSkipped(run));
  return skips.length > 0 && skips.every((run) => runIds.has(actionsRunId(run)));
}

// checks is the normalized required-check list, runIds a Set of workflow run ids as strings.
function checksSkippedByRuns(checks, evidence) {
  return checks
    .filter(isPassingSkip)
    .map((check) => check.name)
    .filter((name) => skippedOnlyByRuns(name, evidence));
}

// Reads the pull request's required checks at its head and names those that pass only on skips by runIds.
function readRequiredChecksSkippedByRuns({ pullRequest, repository, runIds }, commandRunner) {
  const evidence = readRequiredCheckEvidence(repository, pullRequest, commandRunner);
  if (evidence === null) {
    return [];
  }
  const checks = normalizeRequiredChecks(evidence.protection, evidence);
  return checksSkippedByRuns(checks, { checkRuns: evidence.checkRuns, headSha: evidence.headSha, runIds });
}

export { checksSkippedByRuns, readRequiredChecksSkippedByRuns };

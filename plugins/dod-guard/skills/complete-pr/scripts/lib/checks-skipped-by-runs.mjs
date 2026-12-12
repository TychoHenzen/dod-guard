// Finds the required checks that count as passing only because the given workflow runs skipped them.
import { actionsRunId } from "./actions-run-link.mjs";
import { isSkipped } from "./check-normalization.mjs";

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

export { checksSkippedByRuns };

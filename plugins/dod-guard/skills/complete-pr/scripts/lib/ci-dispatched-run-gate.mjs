// Stops a merge that rests on a hand-started ci.yml run which skipped a required check.
import { stop } from "./completion-error.mjs";

const HAND_STARTED_EVENT = "workflow_dispatch";

const RECOVERY = [
  "A hand-started run cannot recover a check that only runs on a pull_request event.",
  "The head needs a pull_request run of ci.yml: report it and end the run.",
].join(" ");

// A run list that lacks the id of a hand-started run cannot be tied to its jobs, so it stops the merge.
function handStartedRunIds(runs, headSha) {
  const handStarted = runs.filter((run) => run.event === HAND_STARTED_EVENT);
  if (!handStarted.every((run) => Number.isSafeInteger(run.id))) {
    stop("unknown_ci_workflow_state", `GitHub returned a hand-started ci.yml run without an id for ${headSha}.`);
  }
  return new Set(handStarted.map((run) => String(run.id)));
}

function skippedChecksMessage(names, headSha) {
  if (names.length === 1) {
    return `Required check ${names[0]} was skipped by the hand-started ci.yml run, so it never ran at head ${headSha}.`;
  }
  const list = names.join(", ");
  return `Required checks ${list} were skipped by the hand-started ci.yml run, so they never ran at head ${headSha}.`;
}

// A skip from a pull_request run is the workflow's own choice and still counts as passing. Only a check whose
// every skip came from a hand-started run stops the merge. Reads nothing when the head has no such run.
async function requireHandStartedRunsRanRequiredChecks(client, pullRequest, runs) {
  const { headSha } = pullRequest;
  const runIds = handStartedRunIds(runs, headSha);
  if (runIds.size === 0) {
    return;
  }
  const names = await client.getRequiredChecksSkippedByRuns(pullRequest, runIds);
  if (names.length > 0) {
    stop("required_check_skipped_by_dispatch", skippedChecksMessage(names, headSha), RECOVERY);
  }
}

export { requireHandStartedRunsRanRequiredChecks };

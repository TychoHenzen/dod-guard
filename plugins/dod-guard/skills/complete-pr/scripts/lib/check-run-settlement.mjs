import { duplicateResult, normalizeCheckRun, normalizeState } from "./check-states.mjs";

// Orders repeated runs of one check by numeric check-run id. A set with a missing or repeated id
// cannot be ordered, so it yields null.
function newestRun(runs) {
  const ids = runs.map((run) => run.id);
  if (!ids.every((id) => Number.isSafeInteger(id)) || new Set(ids).size !== ids.length) {
    return null;
  }
  return runs.reduce((newest, run) => (run.id > newest.id ? run : newest));
}

function sameVerdict(runs, headSha) {
  const [first, ...rest] = runs.map((run) => normalizeCheckRun(run, headSha));
  return rest.every((result) => result.bucket === first.bucket && result.state === first.state);
}

function isSkipped(run) {
  return normalizeState(run.status) === "COMPLETED" && normalizeState(run.conclusion) === "SKIPPED";
}

function hasNoResult(run) {
  return isSkipped(run) || (normalizeState(run.status) === "COMPLETED" && normalizeState(run.conclusion) === "NEUTRAL");
}

// A skipped or neutral run has no result, so it decides a check only when every run of that check
// was skipped or neutral. A dispatched ci.yml run skips a pull_request-only job and must not hide how
// that job ended. This is the same rule as publish's ci-wait-judge.mjs, so both gates agree.
function runsWithResults(runs) {
  const reporting = runs.filter((run) => !hasNoResult(run));
  if (reporting.length === 0) {
    return runs;
  }
  return reporting;
}

// A check can run more than once on one head, for example from a pull_request event and a
// workflow_dispatch event. The newest run that was not skipped or neutral decides, so an older pass never hides
// a newer failure or a run that is still in progress. Runs that cannot be ordered count only when they agree.
function settleRepeatedRuns(name, exactRuns, headSha) {
  const runs = runsWithResults(exactRuns);
  if (runs.length < 2) {
    return { runs };
  }
  const newest = newestRun(runs);
  if (newest) {
    return { runs: [newest] };
  }
  if (sameVerdict(runs, headSha)) {
    return { runs: [runs[0]] };
  }
  return { result: duplicateResult(name) };
}

export { isSkipped, settleRepeatedRuns };

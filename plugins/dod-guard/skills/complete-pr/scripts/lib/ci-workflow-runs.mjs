// Validates the list of ci.yml runs GitHub returns for one head.
import { stop } from "./completion-error.mjs";

const CI_WORKFLOW_PATH = ".github/workflows/ci.yml";

function duplicateRunRecovery(headSha) {
  return [
    "Do not dispatch again. Rerun only the failed jobs of the existing run with:",
    "gh run rerun <run-id> --failed",
    `(list runs with: gh run list --workflow ci.yml --commit ${headSha}).`,
    "Then rerun complete-pr.",
  ].join(" ");
}

function hasRunEvent(run) {
  return Boolean(run) && typeof run === "object" && typeof run.event === "string" && run.event.length > 0;
}

function requireRunEvent(run, headSha) {
  if (!hasRunEvent(run)) {
    stop("unknown_ci_workflow_state", `GitHub returned an invalid ci.yml run event for ${headSha}.`);
  }
}

function groupRunsByEvent(runs, headSha) {
  const runsByEvent = new Map();
  for (const run of runs) {
    requireRunEvent(run, headSha);
    requireExactCiWorkflowRun(run, headSha);
    runsByEvent.set(run.event, [...(runsByEvent.get(run.event) ?? []), run]);
  }
  return runsByEvent;
}

// A run that failed at startup and ran no jobs proves nothing about the head, so it counts for nothing.
// Beside a run that did something it is set aside. Where every run of the event is empty, none is, so a
// lone one still reads as a failed run and two still read as duplicates.
// ASSUMPTION: only startup_failure marks an empty run. A cancelled or failed run with no jobs may still
// carry a real verdict, and treating every run that a newer success follows as empty would drop the stop
// for two real runs.
function withoutEmptyStartupFailures(runs, countRunJobs) {
  if (runs.length === 1) {
    return runs;
  }
  const counting = runs.filter((run) => run.conclusion !== "startup_failure" || countRunJobs(run) > 0);
  if (counting.length === 0) {
    return runs;
  }
  return counting;
}

function requireOneRunPerEvent(runs, event, headSha, countRunJobs) {
  const counting = withoutEmptyStartupFailures(runs, countRunJobs);
  if (counting.length > 1) {
    stop(
      "duplicate_ci_workflow_run",
      `Found multiple ci.yml runs for ${headSha} and event ${event}.`,
      duplicateRunRecovery(headSha),
    );
  }
  return counting[0];
}

// countRunJobs(run) reads how many jobs one run ran. The run list does not carry that number, so it is
// asked only for a startup_failure run that shares its event with another run.
function requireCiWorkflowRun(runs, headSha, countRunJobs) {
  if (!Array.isArray(runs)) {
    stop("unknown_ci_workflow_state", `GitHub returned an invalid run list for ${headSha}.`);
  }
  if (runs.length === 0) {
    return null;
  }

  return [...groupRunsByEvent(runs, headSha)].map(([event, eventRuns]) =>
    requireOneRunPerEvent(eventRuns, event, headSha, countRunJobs),
  );
}

function requireExactCiWorkflowRun(run, headSha) {
  if (!run || typeof run !== "object") {
    stop("unknown_ci_workflow_state", `GitHub returned an invalid ci.yml run for ${headSha}.`);
  }
  requireMatchingCiHead(run, headSha);
  requireCiWorkflowPath(run);

  return run;
}

function requireMatchingCiHead(run, headSha) {
  if (run.head_sha !== headSha) {
    const reportedHead = run.head_sha ?? "<missing>";
    stop("stale_ci_workflow_run", `The ci.yml run reports ${reportedHead}, not trusted head ${headSha}.`);
  }
}

function isCiWorkflowPath(path) {
  return typeof path === "string" && (path === CI_WORKFLOW_PATH || path.startsWith(`${CI_WORKFLOW_PATH}@`));
}

function requireCiWorkflowPath(run) {
  if (!isCiWorkflowPath(run.path)) {
    const workflowPath = run.path ?? "workflow path missing";
    stop("unrelated_ci_workflow_run", `The exact-head Actions run is not ci.yml (${workflowPath}).`);
  }
}

export { isCiWorkflowPath, requireCiWorkflowRun };

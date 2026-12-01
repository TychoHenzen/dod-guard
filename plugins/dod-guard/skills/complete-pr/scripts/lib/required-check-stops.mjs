// The `stopped` results of the required-check wait: states that no amount of waiting at the commit changes.
// observation is { checks, runs } from one poll; clock is { now, startedAt, queueLimitMs } in milliseconds.

function isOpen(run) {
  return run.status !== "completed";
}

function summarizeRuns(runs) {
  return runs.map(({ jobs, ...run }) => ({
    ...run,
    jobs: jobs.map(({ steps: _steps, ...job }) => job),
  }));
}

function stopped(reason, message, observation) {
  return { result: "stopped", reason, message, checks: observation.checks, runs: summarizeRuns(observation.runs) };
}

// A required check in a state such as DUPLICATE or PROVIDER_CONFLICT stays that way however long the
// wait runs. MISSING is different: its run may not have started yet.
function unchangeableStop(observation) {
  if (observation.checks.length === 0) {
    return stopped("no_required_checks", "The base branch requires no check, so no wait can finish.", observation);
  }
  const unchangeable = observation.checks.filter((check) => check.bucket === "unknown" && check.state !== "MISSING");
  if (unchangeable.length === 0) {
    return null;
  }
  const names = unchangeable.map((check) => `${check.name} (${check.state})`).join(", ");
  return stopped("unsupported_check_state", `Required checks in a state no wait can change: ${names}.`, observation);
}

// ASSUMPTION: a required check that has no run while nothing at the commit is queued or running gets one
// queue limit, counted from the start of the wait, before the wait stops. GitHub creates runs a few
// seconds after a push, so the limit covers that delay and a workflow that never creates the check.
function neverRunStop(observation, clock) {
  const missing = observation.checks.filter((check) => check.state === "MISSING");
  if (missing.length === 0 || observation.runs.some(isOpen)) {
    return null;
  }
  if (clock.now - clock.startedAt <= clock.queueLimitMs) {
    return null;
  }
  const names = missing.map((check) => check.name).join(", ");
  const message = `No workflow run at the commit is queued or running, and required checks never ran: ${names}.`;
  return stopped("required_check_never_ran", message, observation);
}

export { neverRunStop, unchangeableStop };

// The required-check wait's results the caller acts on: a glitched job to rerun, or a run stuck in
// GitHub's queue to restart. observation is { checks, runs } from one poll; clock is { now, queueLimitMs }.

const MS_PER_MINUTE = 60_000;

// A job that has a conclusion and every step completed while its status still reads in_progress is a
// provider glitch: GitHub finished the job but never closed it, so the run never ends.
function isGlitched(job) {
  return (
    job.status === "in_progress" && job.conclusion !== null && job.steps.every((step) => step.status === "completed")
  );
}

function glitchedJobs(runs) {
  return runs.flatMap((run) => run.jobs.filter(isGlitched).map((job) => ({ key: `${run.id}/${job.id}`, run, job })));
}

function queuedMs(run, now) {
  return now - Date.parse(run.createdAt);
}

// The same job must read glitched on two polls in a row, so a job caught mid-update is never rerun.
function confirmedGlitch(observation, previousGlitches) {
  const glitch = glitchedJobs(observation.runs).find(({ key }) => previousGlitches.has(key));
  if (!glitch) {
    return null;
  }
  const { run, job } = glitch;
  return {
    result: "glitched_job",
    runId: run.id,
    runName: run.name,
    jobId: job.id,
    jobName: job.name,
    checks: observation.checks,
  };
}

// A queued run past the limit is stuck in GitHub's queue, with or without jobs; the oldest one is named.
function stuckRun(observation, clock) {
  const [stuck] = observation.runs
    .filter((run) => run.status === "queued" && queuedMs(run, clock.now) > clock.queueLimitMs)
    .sort((left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt));
  if (!stuck) {
    return null;
  }
  return {
    result: "stuck_in_queue",
    runId: stuck.id,
    runName: stuck.name,
    createdAt: stuck.createdAt,
    queuedMinutes: Math.floor(queuedMs(stuck, clock.now) / MS_PER_MINUTE),
    jobCount: stuck.jobs.length,
    checks: observation.checks,
  };
}

export { confirmedGlitch, glitchedJobs, MS_PER_MINUTE, stuckRun };

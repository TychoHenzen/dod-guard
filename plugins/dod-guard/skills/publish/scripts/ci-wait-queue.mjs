// Finds a workflow run stuck in GitHub's queue at one commit. Such a run
// creates no check run, so a wait that reads check runs alone sees "not
// started" forever. The 30-minute limit is the one complete-pr's wait uses.
const QUEUE_LIMIT_MINUTES = 30;
const MS_PER_MINUTE = 60_000;

// A rerun keeps the run's id and created_at and resets run_started_at, so the
// queue clock starts at the newest attempt. On a first attempt the two match.
// ASSUMPTION: created_at stands in for a run that reports no run_started_at.
const queuedSince = (run) => run.run_started_at ?? run.created_at;
const isTime = (text) => Number.isFinite(Date.parse(text));
const queuedMinutes = (run, now) => (now - Date.parse(queuedSince(run))) / MS_PER_MINUTE;

function requireRunShape(run) {
  const valid = Number.isSafeInteger(run?.id) && typeof run.status === "string";
  if (!(valid && isTime(run.created_at) && isTime(queuedSince(run)))) {
    throw new Error("GitHub returned a workflow run without a numeric id, a status and a created_at");
  }
}

// GitHub's head_sha filter does the selecting; a run reporting another commit
// is dropped rather than trusted.
async function readWorkflowRuns(gh, repository, sha) {
  const text = await gh(["api", `repos/${repository}/actions/runs?head_sha=${sha}&per_page=100`]);
  const runs = JSON.parse(text).workflow_runs;
  if (!Array.isArray(runs)) {
    throw new Error("GitHub returned no workflow_runs list");
  }
  runs.forEach(requireRunShape);
  return runs.filter((run) => run.head_sha === sha);
}

// A run still queued more than the limit after its newest start is stuck,
// with or without jobs. Every stuck run is named, longest first, because a
// master push starts more than one workflow and each needs its own restart.
function stuckRuns(runs, now) {
  return runs
    .filter((run) => run.status === "queued" && queuedMinutes(run, now) > QUEUE_LIMIT_MINUTES)
    .sort((left, right) => queuedMinutes(right, now) - queuedMinutes(left, now));
}

function queuedFrom(run) {
  const attempt = run.run_attempt ?? 1;
  if (attempt === 1) {
    return `since it was created at ${run.created_at}`;
  }
  return `since attempt ${attempt} started at ${queuedSince(run)}; it was created at ${run.created_at}`;
}

function stuckNote(run, now) {
  const minutes = Math.floor(queuedMinutes(run, now));
  return [
    `STUCK: workflow run ${run.name} (id ${run.id}) has been stuck in GitHub's queue for ${minutes} minutes,`,
    `${queuedFrom(run)}. Waiting does not start it; the publish skill says what to do on exit 4.`,
  ].join(" ");
}

export { readWorkflowRuns, stuckNote, stuckRuns };

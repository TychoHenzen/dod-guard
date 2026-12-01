// The Actions workflow runs of one fixed commit and the jobs of each run still open, read over REST.
// Every value the wait judges is checked here, so a malformed response fails the read instead of
// reading as a run that never ends.
import { ghJsonPages, githubResponseContractError, readNamed } from "./gh-runner.mjs";

function requireRunShape(run, endpoint) {
  const valid =
    Number.isSafeInteger(run?.id) && typeof run.status === "string" && Number.isFinite(Date.parse(run.created_at));
  if (!valid) {
    throw githubResponseContractError(endpoint, "a numeric id, a status and a created_at on every workflow run");
  }
}

function requireJobShape(job, endpoint) {
  if (!(Number.isSafeInteger(job?.id) && typeof job.status === "string")) {
    throw githubResponseContractError(endpoint, "a numeric id and a status on every job");
  }
}

function jobSummary(job) {
  return {
    id: job.id,
    name: job.name ?? null,
    status: job.status,
    conclusion: job.conclusion ?? null,
    steps: (job.steps ?? []).map((step) => ({ name: step.name ?? null, status: step.status ?? null })),
  };
}

function readRunJobs(repository, runId, commandRunner) {
  const endpoint = `repos/${repository}/actions/runs/${runId}/jobs?per_page=100`;
  const jobs = readNamed("workflow run jobs", endpoint, () => ghJsonPages(endpoint, "jobs", commandRunner));
  for (const job of jobs) {
    requireJobShape(job, endpoint);
  }
  return jobs.map(jobSummary);
}

// Jobs are read only for an open run: a completed run's jobs cannot glitch or wait in the queue.
function openRunJobs(repository, run, commandRunner) {
  if (run.status === "completed") {
    return [];
  }
  return readRunJobs(repository, run.id, commandRunner);
}

function runSummary(repository, run, commandRunner) {
  return {
    id: run.id,
    name: run.name ?? null,
    status: run.status,
    conclusion: run.conclusion ?? null,
    createdAt: run.created_at,
    jobs: openRunJobs(repository, run, commandRunner),
  };
}

// The head_sha filter is GitHub's, so a run reporting another commit is dropped rather than trusted.
function readHeadWorkflowRuns(repository, headSha, commandRunner) {
  const endpoint = `repos/${repository}/actions/runs?head_sha=${encodeURIComponent(headSha)}&per_page=100`;
  const runs = readNamed("workflow runs", endpoint, () => ghJsonPages(endpoint, "workflow_runs", commandRunner));
  for (const run of runs) {
    requireRunShape(run, endpoint);
  }
  return runs.filter((run) => run.head_sha === headSha).map((run) => runSummary(repository, run, commandRunner));
}

export { readHeadWorkflowRuns };

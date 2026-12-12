// The ci.yml Actions workflow of one repository: its runs for a head, its check runs, and a dispatch.
import { isCiWorkflowPath } from "./ci-workflow-runs.mjs";
import { ghJson, ghJsonPages, githubResponseContractError, readNamed } from "./gh-runner.mjs";
import { readExactHeadCheckRuns } from "./required-checks.mjs";

// ASSUMPTION: GitHub Actions links each job's check run to .../actions/runs/<run id>/job/<job id>.
const ACTIONS_RUN_LINK = /\/actions\/runs\/(\d+)\/job\//u;

function actionsRunIds(checkRuns) {
  const ids = checkRuns
    .filter((checkRun) => checkRun?.app?.slug === "github-actions")
    .map((checkRun) => ACTIONS_RUN_LINK.exec(checkRun.details_url ?? "")?.[1]);
  return [...new Set(ids.filter(Boolean))];
}

function readRunPath(repository, runId, commandRunner) {
  const endpoint = `repos/${repository}/actions/runs/${runId}`;
  const { data } = readNamed("workflow run", endpoint, () => ghJson(["api", endpoint], [0], commandRunner));
  if (typeof data?.path !== "string") {
    throw githubResponseContractError(endpoint, "the workflow path of the run");
  }
  return data.path;
}

// True when a check run on the head belongs to a ci.yml run. A run read by its id does not depend on
// the list of runs by head, so this still answers while that list is behind.
export function readHasCiCheckRuns(repository, headSha, commandRunner) {
  const endpoint = `repos/${repository}/commits/${headSha}/check-runs?per_page=100`;
  const runIds = actionsRunIds(readExactHeadCheckRuns(endpoint, commandRunner));
  return runIds.some((runId) => isCiWorkflowPath(readRunPath(repository, runId, commandRunner)));
}

export function readCiWorkflowRuns(repository, headSha, commandRunner) {
  const workflowRunsPath = `repos/${repository}/actions/workflows/ci.yml/runs`;
  const query = `?head_sha=${encodeURIComponent(headSha)}&per_page=100`;
  return ghJsonPages(`${workflowRunsPath}${query}`, "workflow_runs", commandRunner);
}

// The run list carries no job count, so this reads the jobs of one run. total_count is the count for
// the latest attempt, which is the attempt the run's conclusion describes.
export function readCiWorkflowRunJobCount(repository, runId, commandRunner) {
  if (!Number.isSafeInteger(runId)) {
    throw githubResponseContractError(`repos/${repository}/actions/workflows/ci.yml/runs`, "an integer id on each run");
  }
  const endpoint = `repos/${repository}/actions/runs/${runId}/jobs?per_page=1`;
  const { data } = readNamed("workflow run jobs", endpoint, () => ghJson(["api", endpoint], [0], commandRunner));
  if (!Number.isSafeInteger(data?.total_count)) {
    throw githubResponseContractError(endpoint, "the integer total_count of jobs");
  }
  return data.total_count;
}

export function dispatchCiWorkflow(repository, branchName, commandRunner) {
  commandRunner([
    "api",
    "--method",
    "POST",
    `repos/${repository}/actions/workflows/ci.yml/dispatches`,
    "-f",
    `ref=${branchName}`,
  ]);
}

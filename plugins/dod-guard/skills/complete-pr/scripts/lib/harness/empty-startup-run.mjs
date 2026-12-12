// An empty startup_failure ci.yml run and the run beside it, for the tests of the check on ci.yml runs.
import { workflowRun } from "../github-client.test-support.mjs";

// biome-ignore lint/security/noSecrets: Client method name, not a credential.
const JOB_COUNT_CALL = "countCiWorkflowRunJobs";

export const EMPTY_RUN_ID = 1;
export const OTHER_RUN_ID = 2;

export function emptyStartupFailure(overrides = {}) {
  return workflowRun("head-1", {
    conclusion: "startup_failure",
    event: "pull_request",
    id: EMPTY_RUN_ID,
    ...overrides,
  });
}

export function otherRun(overrides = {}) {
  return workflowRun("head-1", { event: "pull_request", id: OTHER_RUN_ID, ...overrides });
}

export function jobCountReads(client) {
  return client.calls.filter(([name]) => name === JOB_COUNT_CALL).map(([, runId]) => runId);
}

export function mergeCalls(client) {
  return client.calls.filter(([name]) => name === "mergePullRequest");
}

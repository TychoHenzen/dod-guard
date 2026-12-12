// Fixtures for the tests of the gate that stops a merge resting on a hand-started ci.yml run's skip.
import { FixtureClient } from "../complete-pr.test-support.mjs";
import { mergingPulls, restChecksReader } from "../complete-pr-flows.test-support.mjs";
import { GitHubClient } from "../github-client.mjs";
import { actionsCheckRun, okResponse, workflowRun } from "../github-client.test-support.mjs";
import { restChecksRunner } from "./rest-checks-runner.mjs";

// biome-ignore lint/security/noSecrets: Client method name, not a credential.
const GATE_CALL = "getRequiredChecksSkippedByRuns";
const PULL_RUN_ID = 1;
const HAND_RUN_ID = 2;
const CHECK_RUN_ID_OFFSETS = { "build-test": 1, "quality-guard": 2 };

const pullRequestRun = workflowRun("head-1", { event: "pull_request", id: PULL_RUN_ID });
const handStartedRun = workflowRun("head-1", { event: "workflow_dispatch", id: HAND_RUN_ID });

// The base branch requires build-test and quality-guard, both from GitHub Actions.
const protection = okResponse(
  JSON.stringify({
    checks: [
      // biome-ignore lint/style/useNamingConvention: object keys mirror the GitHub REST field names.
      { app_id: 15_368, context: "build-test" },
      // biome-ignore lint/style/useNamingConvention: object keys mirror the GitHub REST field names.
      { app_id: 15_368, context: "quality-guard" },
    ],
  }),
);

// One job's check run from the workflow run runId. The check run id orders repeated runs of one job.
function job(runId, name, conclusion = "success") {
  return actionsCheckRun(runId, { conclusion, id: runId * 10 + CHECK_RUN_ID_OFFSETS[name], name });
}

// The real REST reader of the checks only the given runs skipped, for FixtureClient's skippedChecksReader option.
function restSkippedChecksReader(responses) {
  const reader = new GitHubClient("owner/repo", 24, restChecksRunner(responses));
  return (pullRequest, runIds) => reader.getRequiredChecksSkippedByRuns(pullRequest, runIds);
}

// A client whose required-check reads go through the real REST readers over the given check runs.
function clientWith({ checkRuns, workflowRuns }) {
  const responses = { checkRuns, protection };
  return new FixtureClient({
    pulls: mergingPulls("MERGED"),
    requiredChecksReader: restChecksReader(responses),
    skippedChecksReader: restSkippedChecksReader(responses),
    workflowRuns,
  });
}

function calls(client, name) {
  return client.calls.filter(([callName]) => callName === name);
}

export { calls, clientWith, GATE_CALL, HAND_RUN_ID, handStartedRun, job, PULL_RUN_ID, pullRequestRun };

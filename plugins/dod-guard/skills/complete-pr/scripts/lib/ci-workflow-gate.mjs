// Reads, and when it is missing dispatches, the exact-head ci.yml run that must pass before the merge.
import { dispatchMissingCiWorkflow, requireTrustedCiHead } from "./ci-workflow-dispatch.mjs";
import { readCiWorkflowState } from "./ci-workflow-state.mjs";
import { stop } from "./completion-error.mjs";
import { requireNoFailedChecks } from "./merge-gates.mjs";

function createCiRecovery(options) {
  return {
    dispatchedHeads: new Set(),
    pollLimit: options.ciRunPollLimit,
    pollMs: options.pollMs,
  };
}

async function ensureCiWorkflowRun(client, pullRequest, recovery) {
  requireTrustedCiHead(client.repository, pullRequest);
  try {
    return await pollCiWorkflowRun(client, pullRequest, recovery);
  } catch (error) {
    // A failed run's stop names only ci.yml, so a required check that failed on the head is reported by name.
    if (error.code === "ci_workflow_failed") {
      requireNoFailedChecks(await client.getRequiredChecks(pullRequest));
    }
    throw error;
  }
}

async function pollCiWorkflowRun(client, pullRequest, recovery) {
  const observedStates = new Set();
  for (let attempt = 0; attempt < recovery.pollLimit; attempt += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: Each convergence poll depends on the preceding GitHub state.
    const observedState = await readOrDispatchCiWorkflow(client, pullRequest, recovery);
    if (observedState === "pass") {
      return observedState;
    }
    observedStates.add(observedState);
    await waitForCiWorkflowAttempt(client, attempt, recovery);
  }

  requireCiWorkflowTimeout(pullRequest.headSha, observedStates);
}

async function readOrDispatchCiWorkflow(client, pullRequest, recovery) {
  const { headSha } = pullRequest;
  const state = await readCiWorkflowState(client, pullRequest);
  if (state) {
    return state;
  }
  // An empty list can be GitHub running behind: a ci.yml check run shows that the head already has a run.
  if (!recovery.dispatchedHeads.has(headSha) && (await client.hasCiCheckRuns(headSha))) {
    return "unlisted";
  }
  return dispatchMissingCiWorkflow(client, pullRequest, recovery);
}

async function waitForCiWorkflowAttempt(client, attempt, recovery) {
  if (attempt + 1 < recovery.pollLimit) {
    await client.wait(recovery.pollMs);
  }
}

function requireCiWorkflowTimeout(headSha, observedStates) {
  if (observedStates.has("pending")) {
    const message = [`Exact-head ci.yml remained pending for ${headSha}`, "after the bounded wait."].join(" ");
    stop("ci_workflow_run_timeout", message);
  }
  if (observedStates.has("unlisted")) {
    const message = [
      `Commit ${headSha} already has ci.yml check runs that the ci.yml run list does not show yet,`,
      "so no run was started.",
    ].join(" ");
    stop("ci_workflow_run_timeout", message, "Run complete-pr again later. Do not start another ci.yml run.");
  }
  const message = [`No exact-head ci.yml run appeared for ${headSha}`, "after the bounded wait."].join(" ");
  stop("ci_workflow_run_timeout", message);
}

export { createCiRecovery, ensureCiWorkflowRun };

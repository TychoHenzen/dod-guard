import { nextValue } from "./fixture-client-options.test-support.mjs";
import { FixturePullClient } from "./fixture-client-pull.test-support.mjs";
import { workflowRun } from "./github-client.test-support.mjs";

export class FixtureCiClient extends FixturePullClient {
  getRequiredChecks(pullRequest) {
    this.calls.push(["getRequiredChecks"]);
    if (this.requiredChecksError) {
      throw this.requiredChecksError;
    }
    if (this.requiredChecksReader) {
      return this.requiredChecksReader(pullRequest);
    }
    return nextValue(this.checks);
  }

  // Without a scripted reader no required check was skipped by the given runs.
  getRequiredChecksSkippedByRuns(pullRequest, runIds) {
    // biome-ignore lint/security/noSecrets: Client method name, not a credential.
    this.calls.push(["getRequiredChecksSkippedByRuns", [...runIds]]);
    return this.skippedChecksReader?.(pullRequest, runIds) ?? [];
  }

  getCiWorkflowRuns(headSha) {
    this.calls.push(["getCiWorkflowRuns", headSha]);
    if (!this.workflowRuns) {
      return [workflowRun(headSha)];
    }
    const runs = nextValue(this.workflowRuns);
    return typeof runs === "function" ? runs(headSha) : runs;
  }

  // A test scripts the job count of each run it expects to be asked about, so an unexpected read fails loudly.
  countCiWorkflowRunJobs(runId) {
    // biome-ignore lint/security/noSecrets: Client method name, not a credential.
    this.calls.push(["countCiWorkflowRunJobs", runId]);
    const counts = this.runJobCounts ?? {};
    if (!(runId in counts)) {
      throw new Error(`No job count scripted for run ${runId}`);
    }
    return counts[runId];
  }

  hasCiCheckRuns(headSha) {
    // biome-ignore lint/security/noSecrets: Client method name, not a credential.
    this.calls.push(["hasCiCheckRuns", headSha]);
    return this.ciCheckRunsReader?.(headSha) ?? false;
  }

  dispatchCiWorkflow(branchName) {
    this.calls.push(["dispatch", branchName]);
    if (this.workflowDispatchError) {
      throw this.workflowDispatchError;
    }
  }

  updateBranch(number, headSha) {
    this.calls.push(["updateBranch", number, headSha]);
  }

  // Without a scripted rule the base does not require up-to-date branches, so no compare runs.
  requiresUpToDateBranches(branchName) {
    this.calls.push(["requiresUpToDateBranches", branchName]);
    return this.upToDateRequired === true;
  }

  countCommitsBehind(baseSha, headSha) {
    this.calls.push(["countCommitsBehind", baseSha, headSha]);
    return this.commitsBehind ?? 0;
  }
}

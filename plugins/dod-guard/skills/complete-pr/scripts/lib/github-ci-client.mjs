import { readRequiredChecksSkippedByRuns } from "./checks-skipped-by-runs.mjs";
import {
  dispatchCiWorkflow,
  readCiWorkflowRunJobCount,
  readCiWorkflowRuns,
  readHasCiCheckRuns,
} from "./ci-workflow.mjs";
import { readRequiredChecks, readRequiresUpToDateBranches } from "./required-checks.mjs";

export class GitHubCiClient {
  #commandRunner;

  constructor(repository, commandRunner) {
    this.repository = repository;
    this.#commandRunner = commandRunner;
  }

  getRequiredChecks(pullRequest) {
    return readRequiredChecks(this.repository, pullRequest, this.#commandRunner);
  }

  getRequiredChecksSkippedByRuns(pullRequest, runIds) {
    return readRequiredChecksSkippedByRuns({ pullRequest, repository: this.repository, runIds }, this.#commandRunner);
  }

  requiresUpToDateBranches(branchName) {
    return readRequiresUpToDateBranches(this.repository, branchName, this.#commandRunner);
  }

  getCiWorkflowRuns(headSha) {
    return readCiWorkflowRuns(this.repository, headSha, this.#commandRunner);
  }

  countCiWorkflowRunJobs(runId) {
    return readCiWorkflowRunJobCount(this.repository, runId, this.#commandRunner);
  }

  hasCiCheckRuns(headSha) {
    return readHasCiCheckRuns(this.repository, headSha, this.#commandRunner);
  }

  dispatchCiWorkflow(branchName) {
    dispatchCiWorkflow(this.repository, branchName, this.#commandRunner);
  }
}

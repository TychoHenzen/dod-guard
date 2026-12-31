import { runGh } from "./gh-runner.mjs";
import { deleteBranchRef, readBranchRef, readCommit, readCommitsBehind } from "./git-refs.mjs";
import { GitHubCiClient } from "./github-ci-client.mjs";
import { readLinkedIssues } from "./linked-issues.mjs";
import { readIssueProjectStatuses } from "./project-reads.mjs";
import { markReady, mergePullRequest, readPullRequest, readPullRequestRefs, updateBranch } from "./pull-requests.mjs";
import { enableRepositoryAutoMerge, readRepository } from "./repository.mjs";
import { readReviewCoverage } from "./review-coverage.mjs";
import { readUnresolvedReviewThreads } from "./review-threads.mjs";

export class GitHubClient extends GitHubCiClient {
  #commandRunner;

  constructor(repository, pullNumber, commandRunner = runGh) {
    super(repository, commandRunner);
    this.pullNumber = pullNumber;
    this.#commandRunner = commandRunner;
  }

  getRepository() {
    return readRepository(this.repository, this.#commandRunner);
  }

  getPullRequest(pullNumber = this.pullNumber) {
    return readPullRequest(this.repository, pullNumber, this.#commandRunner);
  }

  getPullRequestRefs(pullNumber = this.pullNumber) {
    return readPullRequestRefs(this.repository, pullNumber, this.#commandRunner);
  }

  markReady(pullNumber) {
    markReady(this.repository, pullNumber, this.#commandRunner);
  }

  getReviewCoverage(pullNumber = this.pullNumber) {
    return readReviewCoverage(this.repository, pullNumber, this.#commandRunner);
  }

  getUnresolvedReviewThreads(pullNumber = this.pullNumber) {
    return readUnresolvedReviewThreads(this.repository, pullNumber, this.#commandRunner);
  }

  enableRepositoryAutoMerge() {
    enableRepositoryAutoMerge(this.repository, this.#commandRunner);
  }

  mergePullRequest(pullNumber, expectedHead, { method, title, body } = {}) {
    const target = { repository: this.repository, pullNumber, expectedHead, method, title, body };
    return mergePullRequest(target, this.#commandRunner);
  }

  updateBranch(pullNumber, expectedHead) {
    updateBranch({ repository: this.repository, pullNumber, expectedHead }, this.#commandRunner);
  }

  getCommit(sha) {
    return readCommit(this.repository, sha, this.#commandRunner);
  }

  countCommitsBehind(baseSha, headSha) {
    return readCommitsBehind(this.repository, { baseSha, headSha }, this.#commandRunner);
  }

  getLinkedIssues(pullNumber) {
    return readLinkedIssues(this.repository, pullNumber, this.#commandRunner);
  }

  getIssueProjectStatuses(issueNumber) {
    return readIssueProjectStatuses(this.repository, issueNumber, this.#commandRunner);
  }

  getBranchRef(branchName) {
    return readBranchRef(this.repository, branchName, this.#commandRunner);
  }

  getSourceBranchRef(branchName) {
    return this.getBranchRef(branchName);
  }

  getBaseBranchRef(branchName) {
    return this.getBranchRef(branchName);
  }

  deleteBranchRef(branchName) {
    deleteBranchRef(this.repository, branchName, this.#commandRunner);
  }

  async wait(milliseconds) {
    await new Promise((resolve) => setTimeout(resolve, milliseconds));
  }
}

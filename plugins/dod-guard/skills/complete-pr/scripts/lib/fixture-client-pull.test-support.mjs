import { copyLists, nextValue, passThrough } from "./fixture-client-options.test-support.mjs";

export class FixturePullClient {
  constructor(options = {}) {
    this.repository = options.clientRepository ?? "owner/repo";
    this.repositoryDetails = {
      autoMergeAllowed: false,
      canPush: true,
      defaultBranch: "master",
      nameWithOwner: "owner/repo",
      ...options.repository,
    };
    Object.assign(this, copyLists(options), passThrough(options));
    this.commits = options.commits ?? {};
    this.workflowRuns = options.workflowRuns ?? null;
    this.lastPullHeadSha = "head-1";
    this.lastPullBaseSha = "base-1";
    this.calls = [];
  }

  getRepository() {
    return this.repositoryDetails;
  }

  getPullRequest() {
    const value = nextValue(this.pulls);
    this.lastPullHeadSha = value.headSha;
    this.lastPullBaseSha = value.baseSha;
    this.calls.push(["getPullRequest", value.headSha, value.state]);
    return value;
  }

  markReady(number) {
    this.calls.push(["markReady", number]);
  }

  enableRepositoryAutoMerge() {
    this.calls.push(["enableRepositoryAutoMerge"]);
    if (this.enableRepositoryError) {
      throw this.enableRepositoryError;
    }
  }

  mergePullRequest(number, headSha) {
    this.calls.push(["mergePullRequest", number, headSha]);
  }
}

import { FixtureCiClient } from "./fixture-client-ci.test-support.mjs";
import { nextValue } from "./fixture-client-options.test-support.mjs";

export class FixtureClient extends FixtureCiClient {
  getCommit(sha) {
    return this.commits[sha];
  }

  getLinkedIssues() {
    return { linkedIssues: nextValue(this.issues), skippedIssues: [] };
  }

  getIssueProjectStatuses(issueNumber) {
    if (this.projectStatusReader) {
      return this.projectStatusReader(issueNumber);
    }
    return nextValue(this.projectStatuses);
  }

  getBranchRef(branchName) {
    this.calls.push(["getBranchRef", branchName]);
    return nextValue(this.refs);
  }

  getSourceBranchRef(branchName) {
    this.calls.push(["getSourceBranchRef", branchName]);
    return this.sourceRefs ? nextValue(this.sourceRefs) : { sha: this.lastPullHeadSha };
  }

  // Without scripted base tips the live base branch matches the last pull request read.
  getBaseBranchRef(branchName) {
    this.calls.push(["getBaseBranchRef", branchName]);
    if (this.baseRefs) {
      return nextValue(this.baseRefs);
    }
    return { sha: this.lastPullBaseSha };
  }

  getPullRequestRefs(number) {
    this.calls.push(["getPullRequestRefs", number]);
    return this.pullRefs
      ? nextValue(this.pullRefs)
      : [{ kind: "head", ref: `refs/pull/${number}/head`, sha: this.lastPullHeadSha }];
  }

  getReviewCoverage(number) {
    this.calls.push(["getReviewCoverage", number]);
    return nextValue(this.reviewCoverage);
  }

  getUnresolvedReviewThreads(number) {
    this.calls.push(["getUnresolvedReviewThreads", number]);
    const value = nextValue(this.reviewThreads);
    if (value instanceof Error) {
      throw value;
    }
    return value;
  }

  deleteBranchRef(branchName) {
    this.calls.push(["deleteBranchRef", branchName]);
    if (this.deleteBranchError) {
      throw this.deleteBranchError;
    }
  }

  wait() {
    this.calls.push(["wait"]);
  }
}

// One convergence poll: reads the source branch, the pull request API and the temporary pull refs,
// and reports whether all of them name one head.
import { stop } from "./completion-error.mjs";
import { judgeConvergence, readTemporaryRefs } from "./head-convergence-refs.mjs";
import { requireOwnRepositoryHead, validateInitialState } from "./merge-gates.mjs";

function requireSourceHeadUnmoved(branchName, trustedHead, observedSha) {
  if (trustedHead && observedSha !== trustedHead) {
    stop("head_branch_changed", `Source branch ${branchName} moved from ${trustedHead} to ${observedSha}.`);
  }
}

function requireConvergencePullRequest(pullRequest, { allowMerged, initialPullRequest, repository }) {
  if (pullRequest.headBranch !== initialPullRequest.headBranch) {
    const observedBranch = pullRequest.headBranch ?? "<missing>";
    stop(
      "head_branch_changed",
      `Pull request head branch changed from ${initialPullRequest.headBranch} to ${observedBranch}.`,
    );
  }
  if (allowMerged && pullRequest.state === "MERGED") {
    requireOwnRepositoryHead(repository, pullRequest);
    return;
  }
  validateInitialState(repository, pullRequest);
}

function sourceBranchRef(client, branchName) {
  if (typeof client.getSourceBranchRef === "function") {
    return client.getSourceBranchRef(branchName);
  }
  return client.getBranchRef(branchName);
}

async function readSourceBranch(client, { allowMerged, initialPullRequest, trustedHead }) {
  const { headBranch, number } = initialPullRequest;
  const branchRef = await sourceBranchRef(client, headBranch);
  if (!(branchRef || allowMerged)) {
    stop(
      "head_branch_not_found",
      `Source branch ${headBranch} no longer exists while converging pull request #${number}.`,
    );
  }
  if (branchRef) {
    requireSourceHeadUnmoved(headBranch, trustedHead, branchRef.sha);
  }
  return branchRef;
}

function readAttemptPullRequest(client, initialPullRequest, attempt) {
  if (attempt === 0) {
    return initialPullRequest;
  }
  return client.getPullRequest(initialPullRequest.number);
}

async function readHeadConvergenceAttempt(client, input) {
  const { attempt, awaitMergeRef, initialPullRequest, isFinalAttempt, trustedHead } = input;
  const branchRef = await readSourceBranch(client, input);
  const pullRequest = await readAttemptPullRequest(client, initialPullRequest, attempt);
  requireConvergencePullRequest(pullRequest, input);
  const sourceHead = branchRef?.sha ?? pullRequest.headSha;
  requireSourceHeadUnmoved(initialPullRequest.headBranch, trustedHead, sourceHead);
  const observed = {
    branchSha: branchRef?.sha ?? "<absent>",
    pullNumber: initialPullRequest.number,
    pullRequestSha: pullRequest.headSha ?? "<missing>",
    pullHeadSha: "<unread>",
  };
  const reading = { expectedHead: trustedHead ?? sourceHead, observed };
  const refs = await readTemporaryRefs(client, reading);
  observed.pullHeadSha = refs.find((ref) => ref.kind === "head")?.sha ?? "<missing>";
  const converged = judgeConvergence(client, { awaitMergeRef, isFinalAttempt, pullRequest, reading, refs });
  return { converged, observed, pullRequest, sourceHead };
}

export { readHeadConvergenceAttempt };

// Recovers the cleanup of a pull request that already merged.
import { confirmClosedIssues, splitClosingIssues } from "./closing-issue-gate.mjs";
import { stop } from "./completion-error.mjs";
import { waitForHeadConvergence } from "./head-convergence.mjs";
import { inspectRequiredChecks, requireOwnRepositoryHead } from "./merge-gates.mjs";
import { recordMergedCompletion, requireCompletionRoute } from "./merged-completion.mjs";
import { cleanupTrustedBranch } from "./trusted-cleanup.mjs";

const DEFAULT_OPTIONS = {
  headPollLimit: 6,
  issuePollLimit: 6,
  noLinkedIssue: false,
  pollMs: 10_000,
  dryRun: false,
};

function validateMergedRecoveryState(repository, pullRequest) {
  if (pullRequest.state !== "MERGED") {
    stop("not_merged_pull_request", "The selected pull request must already be merged.");
  }
  requireOwnRepositoryHead(repository, pullRequest);
  if (!(pullRequest.headSha && pullRequest.mergeCommitSha)) {
    stop("unverified_merge", "The merged pull request lacks a trusted head or merge commit.");
  }
}

async function requireMergedChecks(client, pullRequest) {
  if (!inspectRequiredChecks(await client.getRequiredChecks(pullRequest))) {
    stop("unverified_merge", "The pull request merged without complete required-check evidence.");
  }
}

async function confirmDoneProjects(client, issues) {
  const projectStatuses = await Promise.all(issues.map((issue) => client.getIssueProjectStatuses(issue.number)));
  for (let index = 0; index < issues.length; index += 1) {
    const statuses = projectStatuses[index];
    if (!Array.isArray(statuses) || statuses.length !== 1 || statuses[0] !== "Done") {
      stop("project_not_done", `Linked issue #${issues[index].number} is not in a Done project status.`);
    }
  }
}

function recoveryResult(pullRequest, cleanup, { linkedIssues, skippedIssues }) {
  return {
    acceptedHead: pullRequest.headSha,
    branch: cleanup.branch,
    headBranch: pullRequest.headBranch,
    linkedIssues,
    local: cleanup.local,
    mergeCommitSha: pullRequest.mergeCommitSha,
    pullNumber: pullRequest.number,
    skippedIssues,
    trustedHead: pullRequest.headSha,
  };
}

// A dry run writes nothing, so it reports no record.
function recoverCompletion(options, pullRequest, linkedIssues) {
  if (options.dryRun) {
    return { records: [], dryRun: true };
  }
  const { headSha, mergeCommitSha, number } = pullRequest;
  return recordMergedCompletion(options, { linkedIssues, mergeCommitSha, pullNumber: number, trustedHead: headSha });
}

async function recoverMergedPullRequest(client, overrides = {}) {
  const options = { ...DEFAULT_OPTIONS, ...overrides };
  requireCompletionRoute(options);
  const repository = await client.getRepository();
  const pullRequest = await client.getPullRequest();
  validateMergedRecoveryState(repository, pullRequest);
  const synchronizedPullRequest = await waitForHeadConvergence(client, {
    allowMerged: true,
    initialPullRequest: pullRequest,
    options,
    repository,
  });
  await requireMergedChecks(client, synchronizedPullRequest);

  const closed = await confirmClosedIssues(client, pullRequest.number, options);
  const closing = splitClosingIssues(repository.nameWithOwner, closed);
  await confirmDoneProjects(client, closing.linkedIssues);
  const completion = await recoverCompletion(options, synchronizedPullRequest, closing.linkedIssues);
  const cleanup = await cleanupTrustedBranch(client, {
    branchName: synchronizedPullRequest.headBranch,
    defaultBranch: repository.defaultBranch,
    dryRun: options.dryRun,
    localGit: options.localGit,
    trustedHead: synchronizedPullRequest.headSha,
  });
  return { ...recoveryResult(synchronizedPullRequest, cleanup, closing), completion };
}

export { recoverMergedPullRequest };

// The steps after a guarded merge. The completion record comes before the branch cleanup, so a
// cleanup stop never leaves a merged delivery without one, and merged recovery writes it on the same terms.
import { confirmClosedIssues, splitClosingIssues } from "./closing-issue-gate.mjs";
import { stop } from "./completion-error.mjs";
import { cleanupTrustedBranch } from "./trusted-cleanup.mjs";

const RECORD_RECOVERY =
  "Never rerun the merge. Fix the cause, finalize the parent unit, then run --recover-merged with the same route flag.";

function requireCompletionRoute(options) {
  if (options.noLinkedIssue || typeof options.completion?.record === "function") {
    return;
  }
  stop("completion_route_missing", "Pass --handoff-file, --ordinary or --no-linked-issue.");
}

// ASSUMPTION: --no-linked-issue names no route, so it records nothing even when the pull request links an issue.
async function recordMergedCompletion(options, merge) {
  if (options.noLinkedIssue) {
    return { records: [] };
  }
  try {
    return await options.completion.record(merge);
  } catch (error) {
    stop(
      "completion_record_failed",
      `Pull request #${merge.pullNumber} merged as ${merge.mergeCommitSha}, but no completion record: ${error.message}`,
      RECORD_RECOVERY,
    );
  }
}

async function finishMergedPullRequest(client, merged) {
  const { acceptedHead, checksPassed, options, pullNumber, pullRequest, repository, trustedHead } = merged;
  if (!(checksPassed && pullRequest.mergeCommitSha)) {
    stop("unverified_merge", "The pull request merged without complete required-check evidence.");
  }
  const closed = await confirmClosedIssues(client, pullNumber, options);
  const { linkedIssues, skippedIssues } = splitClosingIssues(repository.nameWithOwner, closed);
  const merge = { linkedIssues, mergeCommitSha: pullRequest.mergeCommitSha, pullNumber, trustedHead };
  const completion = await recordMergedCompletion(options, merge);
  const cleanup = await cleanupTrustedBranch(client, {
    branchName: pullRequest.headBranch,
    defaultBranch: repository.defaultBranch,
    localGit: options.localGit,
    trustedHead,
  });
  return {
    acceptedHead,
    branch: cleanup.branch,
    completion,
    headBranch: pullRequest.headBranch,
    linkedIssues,
    local: cleanup.local,
    mergeCommitSha: pullRequest.mergeCommitSha,
    pullNumber,
    skippedIssues,
    trustedHead,
  };
}

export { finishMergedPullRequest, recordMergedCompletion, requireCompletionRoute };

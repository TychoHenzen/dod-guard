// The /complete-pr merge loop: ready, guarded base updates, merge, and cleanup.
import { createCiRecovery, ensureCiWorkflowRun } from "./ci-workflow-gate.mjs";
import { requireClosingIssue } from "./closing-issue-gate.mjs";
import { stop } from "./completion-error.mjs";
import { syncBehindBranch, syncHeadMissingBaseCommits } from "./guarded-base-update.mjs";
import { waitForHeadConvergence } from "./head-convergence.mjs";
import {
  inspectRequiredChecks,
  readTrustedPullRequest,
  requireNoUnresolvedThreads,
  validateInitialState,
} from "./merge-gates.mjs";
import { prepareMerge } from "./merge-preparation.mjs";
import { mergeSquash, requireSquashAllowed, requireSquashReadback } from "./guarded-squash.mjs";
import { finishMergedPullRequest, requireCompletionRoute } from "./merged-completion.mjs";

const DEFAULT_OPTIONS = {
  ciRunPollLimit: 12,
  headPollLimit: 6,
  issuePollLimit: 6,
  noLinkedIssue: false,
  pollLimit: 180,
  pollMs: 10_000,
  updatePollLimit: 12,
};

function requireOpenMergeable(pullRequest, pullNumber) {
  if (pullRequest.state !== "OPEN") {
    stop("pull_request_closed", `Pull request #${pullNumber} closed without merging.`);
  }
  if (pullRequest.mergeable === "CONFLICTING" || pullRequest.mergeState === "DIRTY") {
    stop("merge_conflict", `Pull request #${pullNumber} has merge conflicts.`);
  }
}

// Returns the head the next poll must trust.
async function advanceOpenPullRequest(client, step) {
  const { checks, checksPassed, completion, pullRequest, trustedHead } = step;
  const { options, pullNumber } = completion;
  if (pullRequest.mergeState === "BEHIND") {
    await syncBehindBranch(client, { ...completion, trustedHead });
  }
  if (!checksPassed) {
    await client.wait(options.pollMs);
    return trustedHead;
  }
  await syncHeadMissingBaseCommits(client, { ...completion, trustedHead });
  // Only the structured route has these steps. Each stops the run rather than merge.
  await options.completion?.requirePendingCi?.({ headSha: trustedHead, pullNumber });
  await options.completion?.correctDescription?.({ checks, headSha: trustedHead, pullNumber });
  await requireNoUnresolvedThreads(client, pullNumber, options.squash);
  await mergeAcceptedHead(client, completion, trustedHead);
  return trustedHead;
}

async function mergeAcceptedHead(client, completion, trustedHead) {
  const { defaultBranch, pullNumber, options } = completion;
  if (!options.squash) return client.mergePullRequest(pullNumber, trustedHead);
  // An accepted squash is never repeated while GitHub converges its PR readback.
  if (completion.squashCommit) return client.wait(options.pollMs);
  completion.squashCommit = await mergeSquash(client, { defaultBranch, trustedHead, pullNumber, options });
}

async function waitForMerge(client, completion) {
  const { acceptedHead, ciRecovery, defaultBranch, options, pullNumber } = completion;
  let trustedHead = acceptedHead;
  for (let attempt = 0; attempt < options.pollLimit; attempt += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: Merge completion requires ordered polling and guarded mutations.
    const pullRequest = await readTrustedPullRequest(client, { defaultBranch, pullNumber, trustedHead });
    await ensureCiWorkflowRun(client, pullRequest, ciRecovery);
    const checks = await client.getRequiredChecks(pullRequest);
    const checksPassed = inspectRequiredChecks(checks);

    if (pullRequest.state === "MERGED") {
      requireSquashReadback(completion, pullRequest);
      const merged = { acceptedHead, checksPassed, defaultBranch, options, pullNumber, pullRequest, trustedHead };
      return finishMergedPullRequest(client, merged);
    }

    requireOpenMergeable(pullRequest, pullNumber);
    trustedHead = await advanceOpenPullRequest(client, { checks, checksPassed, completion, pullRequest, trustedHead });
  }

  stop("merge_timeout", `Pull request #${pullNumber} did not merge within the bounded wait.`);
}

async function completePullRequest(client, overrides = {}) {
  const options = { ...DEFAULT_OPTIONS, ...overrides };
  requireCompletionRoute(options);
  const repository = await client.getRepository();
  requireSquashAllowed(options, repository);
  const { defaultBranch } = repository;
  const initialPullRequest = await client.getPullRequest();
  validateInitialState(repository, initialPullRequest);
  await requireClosingIssue(client, initialPullRequest.number, options);
  const pullRequest = await waitForHeadConvergence(client, {
    expectedHead: options.pushedHead ?? null,
    initialPullRequest,
    options,
    repository,
  });
  const ciRecovery = createCiRecovery(options);
  await requireNoUnresolvedThreads(client, pullRequest.number, options.squash);

  const acceptedHead = pullRequest.headSha;
  const pullNumber = pullRequest.number;
  await prepareMerge(client, { acceptedHead, ciRecovery, defaultBranch, pullNumber, pullRequest, repository });
  return waitForMerge(client, { acceptedHead, ciRecovery, defaultBranch, options, pullNumber, repository });
}

export { completePullRequest };

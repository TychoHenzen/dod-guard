// Updates a behind pull request against the live base tip, verifies the new head, and stops for a fresh handoff.
import { stop } from "./completion-error.mjs";
import { waitForHeadConvergence } from "./head-convergence.mjs";
import { requireDefaultBase } from "./merge-gates.mjs";

// The pull request's base SHA advances only after GitHub applies the update, so the guard reads the branch ref itself.
async function readBaseBranchTip(client, defaultBranch) {
  const baseRef = await client.getBaseBranchRef(defaultBranch);
  if (!baseRef) {
    stop("base_branch_missing", `The base branch ${defaultBranch} has no remote ref to guard a branch update against.`);
  }
  return baseRef.sha;
}

async function requireGuardedMerge(client, headSha, expectedParents) {
  const commit = await client.getCommit(headSha);
  const parents = new Set(commit.parents);
  const guarded = commit.parents.length === 2 && expectedParents.every((parent) => parents.has(parent));
  if (!guarded) {
    const [previousHead, baseHead] = expectedParents;
    stop(
      "untrusted_base_update",
      `Updated head ${headSha} is not the guarded merge of ${previousHead} and ${baseHead}.`,
    );
  }
}

async function waitForGuardedUpdate(client, update) {
  const { baseHead, defaultBranch, options, previousHead, pullNumber, repository } = update;
  for (let attempt = 0; attempt < options.updatePollLimit; attempt += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: Each poll depends on the preceding GitHub state.
    const pullRequest = await client.getPullRequest(pullNumber);
    requireDefaultBase(pullRequest, defaultBranch);
    if (pullRequest.headSha !== previousHead) {
      // The head is new, so GitHub may still show the merge ref of the previous head.
      const convergedPullRequest = await waitForHeadConvergence(client, {
        awaitMergeRef: true,
        expectedHead: pullRequest.headSha,
        initialPullRequest: pullRequest,
        options,
        repository,
      });
      await requireGuardedMerge(client, convergedPullRequest.headSha, [previousHead, baseHead]);
      return convergedPullRequest;
    }
    await client.wait(options.pollMs);
  }

  stop("base_update_timeout", "GitHub accepted the base update but did not publish its new head in time.");
}

function stopForSyncedBranch(previousHead, syncedHead) {
  const structured =
    `On a structured PR, rebind the handoff to ${syncedHead} (fix-pr-review, "Rebind the handoff") ` +
    "and rerun the finalization proof at it";
  const ordinary = `on an ordinary-path PR, rerun ordinary-proof.mjs with --head-sha ${syncedHead}`;
  stop(
    "branch_synced",
    `The branch moved from ${previousHead} to the verified sync head ${syncedHead}; nothing was merged.`,
    `${structured}; ${ordinary}. Then rerun the helper with --pushed-head ${syncedHead} and the same route flag.`,
  );
}

// Never returns: a synced head has no handoff evidence yet, so the run ends before any merge.
async function updateFromBase(client, update, baseHead) {
  const { defaultBranch, options, pullNumber, repository, trustedHead } = update;
  await client.updateBranch(pullNumber, trustedHead);
  const updatedPullRequest = await waitForGuardedUpdate(client, {
    baseHead,
    defaultBranch,
    options,
    previousHead: trustedHead,
    pullNumber,
    repository,
  });
  stopForSyncedBranch(trustedHead, updatedPullRequest.headSha);
}

// For a pull request that GitHub reports as BEHIND. Never returns.
async function syncBehindBranch(client, update) {
  const baseHead = await readBaseBranchTip(client, update.defaultBranch);
  await updateFromBase(client, update, baseHead);
}

// GitHub reports one merge state, so UNSTABLE, CLEAN or BLOCKED can hide BEHIND, and an owner's merge is not held
// to the up-to-date rule while admins are exempt. Where the base requires up-to-date branches, the commit graph
// decides instead: a trusted head that lacks a commit of the live base tip is synced and the run stops.
async function syncHeadMissingBaseCommits(client, update) {
  const { defaultBranch, trustedHead } = update;
  if (!(await client.requiresUpToDateBranches(defaultBranch))) {
    return;
  }
  const baseHead = await readBaseBranchTip(client, defaultBranch);
  if ((await client.countCommitsBehind(baseHead, trustedHead)) > 0) {
    await updateFromBase(client, update, baseHead);
  }
}

export { syncBehindBranch, syncHeadMissingBaseCommits };

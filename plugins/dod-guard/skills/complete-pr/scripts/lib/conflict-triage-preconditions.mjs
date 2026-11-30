import { baseFreshnessStop } from "./base-freshness.mjs";
import { currentBranch, pendingPaths, readHead, readMergeHead } from "./conflict-triage-checkout.mjs";
import { SHA, TriageStop } from "./conflict-triage-git.mjs";
import { detectPendingMerge } from "./conflict-triage-own-merge.mjs";

// The checks a triage runs before any write: the pull request, the checkout
// position, a clean worktree, and a local, current base.

const PRECONDITIONS = [
  ["pull_request_not_open", "The pull request is not open.", (input) => input.pullRequest.state === "OPEN"],
  [
    "fork_head",
    "The head branch is not in this repository.",
    (input) => input.pullRequest.headRepository === input.repository,
  ],
  [
    "base_not_default",
    "The pull request base is not the default branch.",
    (input) => input.pullRequest.baseBranch === input.defaultBranch,
  ],
  ["trusted_head_invalid", "The trusted head is not a full commit SHA.", (input) => SHA.test(input.trustedHead ?? "")],
  [
    "head_moved",
    "The pull request head is not the trusted head.",
    (input) => input.pullRequest.headSha === input.trustedHead,
  ],
  ["base_unknown", "The pull request base SHA is unknown.", (input) => SHA.test(input.pullRequest.baseSha ?? "")],
];

function checkCheckoutPosition(git, { pullRequest, trustedHead }) {
  const branch = currentBranch(git);
  if (branch !== pullRequest.headBranch) {
    throw new TriageStop("wrong_branch", "The checkout is not on the pull request head branch.", {
      expected: pullRequest.headBranch,
      observed: branch,
    });
  }
  const head = readHead(git);
  if (head !== trustedHead) {
    throw new TriageStop("local_head_mismatch", "The checkout is not at the trusted head.", {
      expected: trustedHead,
      observed: head,
    });
  }
}

function checkCleanWorktree(git) {
  const mergeHead = readMergeHead(git);
  if (mergeHead) {
    throw new TriageStop("merge_in_progress", "A merge is already in progress in this checkout.", {
      observed: mergeHead,
    });
  }
  const pending = pendingPaths(git);
  if (pending.length > 0) {
    throw new TriageStop("worktree_dirty", "The worktree has pending changes.", { paths: pending });
  }
}

function checkBase(git, input) {
  const { pullRequest } = input;
  if (git(["cat-file", "-e", `${pullRequest.baseSha}^{commit}`], [0, 1, 128]).status !== 0) {
    throw new TriageStop(
      "base_not_local",
      "The recorded base commit is not in this clone. Fetch the default branch before the run.",
      { expected: pullRequest.baseSha },
    );
  }
  const stale = baseFreshnessStop(git, input);
  if (stale) {
    throw new TriageStop(stale.code, stale.reason, stale.details);
  }
}

export function checkPreconditions(git, input) {
  detectPendingMerge(git, input.trustedHead);
  for (const [code, reason, holds] of PRECONDITIONS) {
    if (!holds(input)) {
      throw new TriageStop(code, reason, { pullRequest: input.pullRequest, trustedHead: input.trustedHead });
    }
  }
  checkCheckoutPosition(git, input);
  checkCleanWorktree(git);
  checkBase(git, input);
  return { recordedBase: input.pullRequest.baseSha, trustedHead: input.trustedHead };
}

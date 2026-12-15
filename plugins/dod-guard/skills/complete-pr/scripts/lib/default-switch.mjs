import { refExists, tryGit } from "./git-runner.mjs";
import { SUBMODULE_UPDATE } from "./submodule-sync.mjs";

function refused(currentCheckout) {
  return { branch: "switch_refused", currentCheckout };
}

// Where the local default branch stands once origin's has been fetched:
//   behind      the local branch is an ancestor of origin's, so it fast-forwards
//   missing     origin's branch is known and the checkout has no local one
//   diverged    the local branch holds commits that origin's lacks
//   unavailable the fetch failed, or the checkout does not follow origin's default branch
// ASSUMPTION: a fetch that leaves no origin/<default> means the checkout follows other branches
// only, as a single-branch clone does, so nothing here may create the branch or move the checkout.
function compareToOrigin(runner, defaultBranch) {
  if (tryGit(runner, ["fetch", "--no-tags", "origin", defaultBranch])) {
    return "unavailable";
  }
  if (!refExists(runner, `refs/remotes/origin/${defaultBranch}`)) {
    return "unavailable";
  }
  if (!refExists(runner, `refs/heads/${defaultBranch}`)) {
    return "missing";
  }
  const ancestor = runner(["merge-base", "--is-ancestor", defaultBranch, `origin/${defaultBranch}`], [0, 1]);
  if (ancestor.status === 0) {
    return "behind";
  }
  return "diverged";
}

// Null when the comparison leaves no safe way onto the default branch.
function switchCommand(comparison, defaultBranch) {
  if (comparison === "behind") {
    return ["switch", defaultBranch];
  }
  if (comparison === "missing") {
    return ["switch", "--track", "-c", defaultBranch, `origin/${defaultBranch}`];
  }
  return null;
}

// Runs after the switch to the default branch, whichever way the fast-forward goes.
function settleOnDefault(runner, branchName, defaultBranch) {
  if (!tryGit(runner, ["merge", "--ff-only", `origin/${defaultBranch}`])) {
    return { branch: null, currentCheckout: "switched_to_default" };
  }
  if (tryGit(runner, ["switch", branchName])) {
    return refused("switched_to_default");
  }
  return refused("unchanged");
}

// ASSUMPTION: only the position the checkout settles on is visible to anyone,
// so one update after the last move covers the switch, the fast-forward and
// the switch back, without checking a large submodule out twice. The merged
// branch may still go when the update fails, so the result names git's reason
// instead of throwing after the pull request has merged.
function withSubmodulesMoved(runner, moved) {
  const failure = tryGit(runner, SUBMODULE_UPDATE);
  if (failure) {
    return { ...moved, staleSubmodules: failure };
  }
  return moved;
}

// branch is null only when the checkout now sits on the updated default branch, so the merged branch may go.
function moveCurrentCheckoutToDefault(runner, branchName, defaultBranch) {
  const command = switchCommand(compareToOrigin(runner, defaultBranch), defaultBranch);
  if (!command || tryGit(runner, command)) {
    return refused("unchanged");
  }
  return withSubmodulesMoved(runner, settleOnDefault(runner, branchName, defaultBranch));
}

// For a checkout already on the default branch, so nothing switches.
function fastForwardCurrentDefault(runner, defaultBranch) {
  if (
    compareToOrigin(runner, defaultBranch) !== "behind" ||
    tryGit(runner, ["merge", "--ff-only", `origin/${defaultBranch}`])
  ) {
    return { currentCheckout: "fast_forward_refused" };
  }
  return withSubmodulesMoved(runner, { currentCheckout: "fast_forwarded" });
}

export { fastForwardCurrentDefault, moveCurrentCheckoutToDefault };

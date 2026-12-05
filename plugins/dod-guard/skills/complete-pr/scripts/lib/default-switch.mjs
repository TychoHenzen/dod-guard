import { tryGit } from "./git-runner.mjs";
import { SUBMODULE_UPDATE } from "./submodule-sync.mjs";

function refused(currentCheckout) {
  return { branch: "switch_refused", currentCheckout };
}

// True when origin's default branch was fetched and the local default branch can fast-forward to it.
function defaultCanFastForward(runner, defaultBranch) {
  if (tryGit(runner, ["fetch", "--no-tags", "origin", defaultBranch])) {
    return false;
  }
  return runner(["merge-base", "--is-ancestor", defaultBranch, `origin/${defaultBranch}`], [0, 1]).status === 0;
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
  if (!defaultCanFastForward(runner, defaultBranch) || tryGit(runner, ["switch", defaultBranch])) {
    return refused("unchanged");
  }
  return withSubmodulesMoved(runner, settleOnDefault(runner, branchName, defaultBranch));
}

// For a checkout already on the default branch, so nothing switches.
function fastForwardCurrentDefault(runner, defaultBranch) {
  const fetched = defaultCanFastForward(runner, defaultBranch);
  if (!fetched || tryGit(runner, ["merge", "--ff-only", `origin/${defaultBranch}`])) {
    return { currentCheckout: "fast_forward_refused" };
  }
  return withSubmodulesMoved(runner, { currentCheckout: "fast_forwarded" });
}

export { fastForwardCurrentDefault, moveCurrentCheckoutToDefault };

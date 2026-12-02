import { tryGit } from "./git-runner.mjs";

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

// branch is null only when the checkout now sits on the updated default branch, so the merged branch may go.
function moveCurrentCheckoutToDefault(runner, branchName, defaultBranch) {
  if (!defaultCanFastForward(runner, defaultBranch) || tryGit(runner, ["switch", defaultBranch])) {
    return refused("unchanged");
  }
  if (!tryGit(runner, ["merge", "--ff-only", `origin/${defaultBranch}`])) {
    return { branch: null, currentCheckout: "switched_to_default" };
  }
  if (tryGit(runner, ["switch", branchName])) {
    return refused("switched_to_default");
  }
  return refused("unchanged");
}

export { moveCurrentCheckoutToDefault };

import { fastForwardCurrentDefault, moveCurrentCheckoutToDefault } from "./default-switch.mjs";
import { runGit, tryGit } from "./git-runner.mjs";

export class LocalGit {
  #commandRunner;

  constructor(commandRunner = runGit) {
    this.#commandRunner = commandRunner;
  }

  #run(args, acceptedExitCodes = [0]) {
    return this.#commandRunner(args, acceptedExitCodes);
  }

  #currentCheckoutIsDirty() {
    const root = this.#run(["rev-parse", "--show-toplevel"]).stdout.trim();
    return this.#run(["-C", root, "status", "--porcelain"]).stdout.trim().length > 0;
  }

  #deleteBranch(branchName) {
    const failure = tryGit(this.#commandRunner, ["branch", "-d", "--", branchName]);
    if (this.hasLocalBranch(branchName)) {
      return "delete_refused";
    }
    if (failure) {
      return "already_absent";
    }
    return "deleted";
  }

  // Null when the directory is not a checkout or has no origin; a missing git binary still throws.
  originUrl() {
    try {
      return this.#run(["remote", "get-url", "origin"]).stdout.trim() || null;
    } catch (error) {
      if (error.code === "ENOENT") {
        throw error;
      }
      return null;
    }
  }

  currentBranch() {
    return this.#run(["branch", "--show-current"]).stdout.trim();
  }

  hasLocalBranch(branchName) {
    return this.#run(["show-ref", "--verify", "--quiet", `refs/heads/${branchName}`], [0, 1]).status === 0;
  }

  #cleanupCurrentBranch(branchName, defaultBranch, dryRun) {
    if (this.#currentCheckoutIsDirty()) {
      return { branch: "retained_dirty", currentCheckout: "unchanged" };
    }
    if (dryRun) {
      return { branch: "would_delete", currentCheckout: "would_switch_to_default" };
    }
    const moved = moveCurrentCheckoutToDefault(this.#commandRunner, branchName, defaultBranch);
    if (moved.branch) {
      return moved;
    }
    // The spread keeps staleSubmodules, which the move adds when a submodule could not follow HEAD.
    return { ...moved, branch: this.#deleteBranch(branchName) };
  }

  // Only a clean checkout of the default branch fast-forwards. Every other checkout stays.
  #settleCheckout(currentBranch, defaultBranch, dryRun) {
    if (currentBranch !== defaultBranch || this.#currentCheckoutIsDirty()) {
      return { currentCheckout: "unchanged" };
    }
    if (dryRun) {
      return { currentCheckout: "would_fast_forward" };
    }
    return fastForwardCurrentDefault(this.#commandRunner, defaultBranch);
  }

  cleanupBranch(branchName, defaultBranch, { dryRun = false } = {}) {
    const currentBranch = this.currentBranch();
    // This comes first so `git branch -d` sees the merge commit.
    const checkout = this.#settleCheckout(currentBranch, defaultBranch, dryRun);
    if (!this.hasLocalBranch(branchName)) {
      return { branch: "already_absent", ...checkout };
    }
    if (branchName === defaultBranch) {
      return { branch: "delete_refused", ...checkout };
    }
    if (currentBranch === branchName) {
      return this.#cleanupCurrentBranch(branchName, defaultBranch, dryRun);
    }
    if (dryRun) {
      return { branch: "would_delete", ...checkout };
    }
    return { branch: this.#deleteBranch(branchName), ...checkout };
  }
}

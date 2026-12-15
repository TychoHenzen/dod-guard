import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import { commit, sh } from "./conflict-triage.test-support.mjs";
import { branchBehindAssetsMove, cleanupIn } from "./testing/cleanup-checkout.mjs";
import { useFileSubmodules } from "./testing/git-file-protocol.mjs";
import { TARGET_BRANCH } from "./testing/local-git-fixture.mjs";
import { assetsHead, createSubmoduleOrigin } from "./testing/submodule-fixture.mjs";

useFileSubmodules();

function localBranches(checkout) {
  return sh(checkout, ["branch", "--format=%(refname:short)"]).split("\n");
}

// A checkout on the pushed pull request branch, which origin has merged into master.
function withMergedBranch(use) {
  const repos = createSubmoduleOrigin();
  try {
    branchBehindAssetsMove(repos, repos.work);
    use(repos);
  } finally {
    repos.cleanup();
  }
}

test("creates the missing local default branch from origin's and deletes the merged branch", () => {
  withMergedBranch((repos) => {
    sh(repos.work, ["branch", "-D", "master"]);

    const cleanup = cleanupIn(repos.work);

    assert.deepEqual(cleanup, { branch: "deleted", currentCheckout: "switched_to_default" });
    assert.equal(sh(repos.work, ["branch", "--show-current"]), "master");
    assert.equal(sh(repos.work, ["rev-parse", "master"]), sh(repos.origin, ["rev-parse", "master"]));
    assert.equal(sh(repos.work, ["rev-parse", "--abbrev-ref", "master@{upstream}"]), "origin/master");
    assert.deepEqual(localBranches(repos.work), ["master"]);
    assert.equal(assetsHead(repos.work), repos.second);
    assert.equal(sh(repos.work, ["status", "--porcelain"]), "");
  });
});

test("leaves a single-branch clone on the merged branch and reports the refusal", () => {
  withMergedBranch((repos) => {
    const single = join(repos.root, "single");
    sh(repos.root, ["clone", "-q", "--single-branch", "--branch", TARGET_BRANCH, repos.origin, single]);
    assert.deepEqual(localBranches(single), [TARGET_BRANCH]);

    const cleanup = cleanupIn(single);

    assert.deepEqual(cleanup, { branch: "switch_refused", currentCheckout: "unchanged" });
    assert.equal(sh(single, ["branch", "--show-current"]), TARGET_BRANCH);
    assert.deepEqual(localBranches(single), [TARGET_BRANCH]);
  });
});

test("refuses to switch when the local default branch has diverged from origin's", () => {
  withMergedBranch((repos) => {
    sh(repos.work, ["switch", "-q", "master"]);
    commit(repos.work, { "local-only.txt": "local\n" }, "local only");
    sh(repos.work, ["switch", "-q", TARGET_BRANCH]);

    const cleanup = cleanupIn(repos.work);

    assert.deepEqual(cleanup, { branch: "switch_refused", currentCheckout: "unchanged" });
    assert.equal(sh(repos.work, ["branch", "--show-current"]), TARGET_BRANCH);
    assert.deepEqual(localBranches(repos.work), [TARGET_BRANCH, "master"]);
  });
});

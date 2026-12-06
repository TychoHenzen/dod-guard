// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: The tests list a submodule directory.
import { readdirSync } from "node:fs";
// biome-ignore lint/correctness/noNodejsModules: The tests address fixture files.
import { join } from "node:path";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { sh } from "./conflict-triage.test-support.mjs";
import { LocalGit } from "./local-git.mjs";
import { branchBehindAssetsMove, cleanupIn } from "./testing/cleanup-checkout.mjs";
import { useFileSubmodules } from "./testing/git-file-protocol.mjs";
import {
  createGitFixture,
  currentBranchEntries,
  fastForwardEntries,
  result,
  TARGET_BRANCH,
} from "./testing/local-git-fixture.mjs";
import { assetsHead, cloneOrigin, createSubmoduleOrigin } from "./testing/submodule-fixture.mjs";

useFileSubmodules();

// git submodule status marks a submodule the checkout never initialized with a leading "-".
const UNINITIALIZED = /^-/u;

test("moves an initialized submodule to the commit the updated default branch records", () => {
  const repos = createSubmoduleOrigin();
  try {
    branchBehindAssetsMove(repos, repos.work);
    assert.equal(assetsHead(repos.work), repos.first);

    const cleanup = cleanupIn(repos.work);

    assert.deepEqual(cleanup, { branch: "deleted", currentCheckout: "switched_to_default" });
    assert.equal(assetsHead(repos.work), repos.second);
    assert.equal(sh(repos.work, ["status", "--porcelain"]), "");
  } finally {
    repos.cleanup();
  }
});

test("leaves a submodule the checkout never initialized uninitialized", () => {
  const repos = createSubmoduleOrigin();
  try {
    const fresh = cloneOrigin(repos, "fresh");
    branchBehindAssetsMove(repos, fresh);

    const cleanup = cleanupIn(fresh);

    assert.deepEqual(cleanup, { branch: "deleted", currentCheckout: "switched_to_default" });
    assert.deepEqual(readdirSync(join(fresh, "Assets")), []);
    assert.match(sh(fresh, ["submodule", "status"]), UNINITIALIZED);
    assert.equal(sh(fresh, ["status", "--porcelain"]), "");
  } finally {
    repos.cleanup();
  }
});

test("still deletes the merged branch and names git's reason when a submodule cannot follow", () => {
  const fixture = createGitFixture([
    ...currentBranchEntries(result(), [result(), result("", 1)]),
    ...fastForwardEntries(new Error("Unable to checkout in submodule path 'Assets'")),
    [["branch", "-d", "--", TARGET_BRANCH], [result()]],
  ]);

  const cleanup = new LocalGit(fixture.runner).cleanupBranch(TARGET_BRANCH, "master");

  assert.deepEqual(cleanup, {
    branch: "deleted",
    currentCheckout: "switched_to_default",
    staleSubmodules: "Unable to checkout in submodule path 'Assets'",
  });
});

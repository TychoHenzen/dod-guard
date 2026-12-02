// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: The tests list a submodule directory.
import { readdirSync } from "node:fs";
// biome-ignore lint/correctness/noNodejsModules: The tests address fixture files.
import { join } from "node:path";
// biome-ignore lint/correctness/noNodejsModules: LocalGit runs git in the current directory.
import process from "node:process";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { commit, sh } from "./conflict-triage.test-support.mjs";
import { LocalGit } from "./local-git.mjs";
import { useFileSubmodules } from "./testing/git-file-protocol.mjs";
import {
  createGitFixture,
  currentBranchEntries,
  result,
  submoduleUpdateEntry,
  TARGET_BRANCH,
} from "./testing/local-git-fixture.mjs";
import { assetsHead, cloneOrigin, createSubmoduleOrigin, mergeOnOrigin } from "./testing/submodule-fixture.mjs";

useFileSubmodules();

// git submodule status marks a submodule the checkout never initialized with a leading "-".
const UNINITIALIZED = /^-/;

// LocalGit runs git in the current directory, as complete-pr does after --repo-dir.
function cleanupIn(checkout) {
  const previous = process.cwd();
  process.chdir(checkout);
  try {
    return new LocalGit().cleanupBranch(TARGET_BRANCH, "master");
  } finally {
    process.chdir(previous);
  }
}

// The PBI branch leaves Assets alone while master moves it, which is the case
// where the switch to master used to leave the old Assets commit checked out.
function branchBehindAssetsMove(repos, checkout) {
  sh(checkout, ["switch", "-q", "-c", TARGET_BRANCH]);
  commit(checkout, { "feature.txt": "feature\n" }, "feature");
  sh(checkout, ["push", "-q", "origin", TARGET_BRANCH]);
  mergeOnOrigin(repos, TARGET_BRANCH, repos.second);
}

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
    [["fetch", "--no-tags", "origin", "master"], [result()]],
    [["merge-base", "--is-ancestor", "master", "origin/master"], [result()]],
    [["switch", "master"], [result()]],
    [["merge", "--ff-only", "origin/master"], [result()]],
    submoduleUpdateEntry(new Error("Unable to checkout in submodule path 'Assets'")),
    [["branch", "-d", "--", TARGET_BRANCH], [result()]],
  ]);

  const cleanup = new LocalGit(fixture.runner).cleanupBranch(TARGET_BRANCH, "master");

  assert.deepEqual(cleanup, {
    branch: "deleted",
    currentCheckout: "switched_to_default",
    staleSubmodules: "Unable to checkout in submodule path 'Assets'",
  });
});

// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { LocalGit } from "./local-git.mjs";
import {
  createGitFixture,
  defaultBranchEntries,
  result,
  submoduleUpdateEntry,
  TARGET_BRANCH,
} from "./testing/local-git-fixture.mjs";

const FETCH = ["fetch", "--no-tags", "origin", "master"];
const BASE = ["merge-base", "--is-ancestor", "master", "origin/master"];
const MERGE = ["merge", "--ff-only", "origin/master"];
const SHOW_TARGET = ["show-ref", "--verify", "--quiet", `refs/heads/${TARGET_BRANCH}`];

function ranAny(calls, names) {
  return calls.some((args) => names.includes(args[0]));
}

test("refuses a diverged default checkout and runs no merge", () => {
  const fixture = createGitFixture([
    ...defaultBranchEntries(),
    [FETCH, [result()]],
    [BASE, [result("", 1)]],
    [SHOW_TARGET, [result(), result("", 1)]],
    [["branch", "-d", "--", TARGET_BRANCH], [result()]],
  ]);

  const cleanup = new LocalGit(fixture.runner).cleanupBranch(TARGET_BRANCH, "master");

  assert.deepEqual(cleanup, { branch: "deleted", currentCheckout: "fast_forward_refused" });
  assert.equal(ranAny(fixture.calls, ["merge"]), false);
});

test("plans the fast-forward in a dry run and changes nothing", () => {
  const fixture = createGitFixture([...defaultBranchEntries(), [SHOW_TARGET, [result()]]]);

  const cleanup = new LocalGit(fixture.runner).cleanupBranch(TARGET_BRANCH, "master", { dryRun: true });

  assert.deepEqual(cleanup, { branch: "would_delete", currentCheckout: "would_fast_forward" });
  assert.equal(ranAny(fixture.calls, ["fetch", "merge"]), false);
});

test("names git's reason when a submodule cannot follow", () => {
  const fixture = createGitFixture([
    ...defaultBranchEntries(),
    [FETCH, [result()]],
    [BASE, [result()]],
    [MERGE, [result()]],
    submoduleUpdateEntry(new Error("stuck submodule")),
    [SHOW_TARGET, [result("", 1)]],
  ]);

  const cleanup = new LocalGit(fixture.runner).cleanupBranch(TARGET_BRANCH, "master");

  assert.deepEqual(cleanup, {
    branch: "already_absent",
    currentCheckout: "fast_forwarded",
    staleSubmodules: "stuck submodule",
  });
});

// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { LocalGit } from "./local-git.mjs";
import {
  createGitFixture,
  currentBranchEntries,
  hasWorktreeCommand,
  result,
  submoduleUpdateEntry,
  TARGET_BRANCH,
} from "./testing/local-git-fixture.mjs";

test("moves a clean current checkout before deleting the merged local branch", () => {
  const fixture = createGitFixture([
    ...currentBranchEntries(result(), [result(), result("", 1)]),
    [["fetch", "--no-tags", "origin", "master"], [result()]],
    [["merge-base", "--is-ancestor", "master", "origin/master"], [result()]],
    [["switch", "master"], [result()]],
    [["merge", "--ff-only", "origin/master"], [result()]],
    submoduleUpdateEntry(),
    [["branch", "-d", "--", TARGET_BRANCH], [result()]],
  ]);
  const git = new LocalGit(fixture.runner);

  const cleanup = git.cleanupBranch(TARGET_BRANCH, "master");

  assert.deepEqual(cleanup, { branch: "deleted", currentCheckout: "switched_to_default" });
  assert.equal(hasWorktreeCommand(fixture.calls), false);
});

test("retains a local branch when Git refuses deletion", () => {
  const fixture = createGitFixture([
    [["branch", "--show-current"], [result("master\n")]],
    [
      ["show-ref", "--verify", "--quiet", `refs/heads/${TARGET_BRANCH}`],
      [result(), result()],
    ],
    [["branch", "-d", "--", TARGET_BRANCH], [new Error("branch is checked out elsewhere")]],
  ]);
  const git = new LocalGit(fixture.runner);

  const cleanup = git.cleanupBranch(TARGET_BRANCH, "master");

  assert.deepEqual(cleanup, { branch: "delete_refused", currentCheckout: "unchanged" });
  assert.equal(hasWorktreeCommand(fixture.calls), false);
});

test("preserves the local branch when the default branch cannot fast-forward", () => {
  const fixture = createGitFixture([
    ...currentBranchEntries(),
    [["fetch", "--no-tags", "origin", "master"], [result()]],
    [["merge-base", "--is-ancestor", "master", "origin/master"], [result("", 1)]],
  ]);
  const git = new LocalGit(fixture.runner);

  const cleanup = git.cleanupBranch(TARGET_BRANCH, "master");

  assert.deepEqual(cleanup, { branch: "switch_refused", currentCheckout: "unchanged" });
  assert.equal(hasWorktreeCommand(fixture.calls), false);
  assert.equal(
    fixture.calls.some((args) => args[0] === "switch"),
    false,
  );
  assert.equal(
    fixture.calls.some((args) => args[0] === "branch" && args[1] === "-d"),
    false,
  );
});

test("restores the feature checkout if fast-forward fails after the switch", () => {
  const fixture = createGitFixture([
    ...currentBranchEntries(),
    [["fetch", "--no-tags", "origin", "master"], [result()]],
    [["merge-base", "--is-ancestor", "master", "origin/master"], [result()]],
    [["switch", "master"], [result()]],
    [["merge", "--ff-only", "origin/master"], [new Error("not a fast-forward")]],
    [["switch", TARGET_BRANCH], [result()]],
    submoduleUpdateEntry(),
  ]);
  const git = new LocalGit(fixture.runner);

  const cleanup = git.cleanupBranch(TARGET_BRANCH, "master");

  assert.deepEqual(cleanup, { branch: "switch_refused", currentCheckout: "unchanged" });
  assert.equal(hasWorktreeCommand(fixture.calls), false);
  assert.equal(
    fixture.calls.some((args) => args[0] === "branch" && args[1] === "-d"),
    false,
  );
});

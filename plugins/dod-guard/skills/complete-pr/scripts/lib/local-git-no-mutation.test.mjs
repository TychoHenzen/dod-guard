// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { LocalGit } from "./local-git.mjs";
import {
  createGitFixture,
  currentBranchEntries,
  defaultBranchEntries,
  hasWorktreeCommand,
  result,
  TARGET_BRANCH,
} from "./testing/local-git-fixture.mjs";

test("preserves the current branch and dirty files", () => {
  const fixture = createGitFixture(currentBranchEntries(result(" M user-work.txt\n")));
  const git = new LocalGit(fixture.runner);

  const cleanup = git.cleanupBranch(TARGET_BRANCH, "master");

  assert.deepEqual(cleanup, { branch: "retained_dirty", currentCheckout: "unchanged" });
  assert.equal(hasWorktreeCommand(fixture.calls), false);
  assert.equal(
    fixture.calls.some((args) => args[0] === "switch" || (args[0] === "branch" && args[1] === "-d")),
    false,
  );
});

test("dry run describes current-checkout cleanup without mutating Git", () => {
  const fixture = createGitFixture(currentBranchEntries());
  const git = new LocalGit(fixture.runner);

  const cleanup = git.cleanupBranch(TARGET_BRANCH, "master", { dryRun: true });

  assert.deepEqual(cleanup, { branch: "would_delete", currentCheckout: "would_switch_to_default" });
  assert.equal(hasWorktreeCommand(fixture.calls), false);
  assert.equal(
    fixture.calls.some(
      (args) => ["fetch", "switch", "merge"].includes(args[0]) || (args[0] === "branch" && args[1] === "-d"),
    ),
    false,
  );
});

test("does not delete a missing local branch", () => {
  const fixture = createGitFixture([
    ...defaultBranchEntries(result(" M user-work.txt\n")),
    [["show-ref", "--verify", "--quiet", `refs/heads/${TARGET_BRANCH}`], [result("", 1)]],
  ]);
  const git = new LocalGit(fixture.runner);

  const cleanup = git.cleanupBranch(TARGET_BRANCH, "master");

  assert.deepEqual(cleanup, { branch: "already_absent", currentCheckout: "unchanged" });
  assert.equal(hasWorktreeCommand(fixture.calls), false);
});

test("originUrl returns the trimmed origin remote", () => {
  const fixture = createGitFixture([
    [["remote", "get-url", "origin"], [result("https://github.com/owner/repo.git\n")]],
  ]);

  assert.equal(new LocalGit(fixture.runner).originUrl(), "https://github.com/owner/repo.git");
});

test("originUrl is null outside a checkout and when origin is missing", () => {
  const notRepository = createGitFixture([
    [["remote", "get-url", "origin"], [new Error("fatal: not a git repository")]],
  ]);
  const noOrigin = createGitFixture([[["remote", "get-url", "origin"], [result("")]]]);

  assert.equal(new LocalGit(notRepository.runner).originUrl(), null);
  assert.equal(new LocalGit(noOrigin.runner).originUrl(), null);
});

test("originUrl rethrows a missing git binary instead of reporting no checkout", () => {
  const missing = Object.assign(new Error("spawnSync git ENOENT"), { code: "ENOENT" });
  const fixture = createGitFixture([[["remote", "get-url", "origin"], [missing]]]);

  assert.throws(() => new LocalGit(fixture.runner).originUrl(), { code: "ENOENT" });
});

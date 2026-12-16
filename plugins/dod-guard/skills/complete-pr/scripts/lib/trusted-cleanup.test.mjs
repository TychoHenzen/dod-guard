// The remote branch cleanup after a merge: GitHub can keep showing a deleted branch for a moment, so the helper
// looks again before it decides the delete did not take.
import assert from "node:assert/strict";
import test from "node:test";
import { completePullRequest } from "./complete-pr.mjs";
import { createFixtureLocalGit, FixtureClient, immediateOptions } from "./complete-pr.test-support.mjs";
import { callsNamed, mergedPull, mergingPulls } from "./harness/merge-recording.mjs";
import { recoverMergedPullRequest } from "./merged-recovery.mjs";
import { cleanupTrustedBranch } from "./trusted-cleanup.mjs";

const BRANCH = "codex/24-complete-pr";
const STILL_THERE = { sha: "head-1" };
const MOVED_ON = { sha: "head-9" };
const LOCAL_CLEANUP = [[BRANCH, "master", { dryRun: false }]];
const WAIT_MS = 2000;
const ONE_WAIT = [WAIT_MS];
const WAITS_WHEN_NEVER_GONE = Array.from({ length: 5 }, () => WAIT_MS);
// The look before the delete, the look right after it, and one more after each wait.
const LOOKS_WHEN_NEVER_GONE = 2 + WAITS_WHEN_NEVER_GONE.length;
const LOOKS_WHEN_GONE_ON_SECOND = 3;
const LOOKS_WHEN_DELETE_FAILED = 2;

function cleanupOf(localGit) {
  return { branchName: BRANCH, defaultBranch: "master", localGit, trustedHead: "head-1" };
}

test("a branch still shown on the first look after the delete and gone on the second is deleted", async () => {
  const localGit = createFixtureLocalGit();
  const client = new FixtureClient({ refs: [STILL_THERE, STILL_THERE, null] });

  const result = await cleanupTrustedBranch(client, cleanupOf(localGit));

  assert.equal(result.branch, "deleted");
  assert.deepEqual(client.waitDurations, ONE_WAIT);
  assert.equal(callsNamed(client, "getBranchRef").length, LOOKS_WHEN_GONE_ON_SECOND);
  assert.equal(callsNamed(client, "deleteBranchRef").length, 1);
  assert.deepEqual(localGit.calls, LOCAL_CLEANUP);
});

test("a branch that stays on every look stops with branch_delete_unconfirmed before local cleanup", async () => {
  const localGit = createFixtureLocalGit();
  const client = new FixtureClient({ refs: [STILL_THERE] });

  await assert.rejects(cleanupTrustedBranch(client, cleanupOf(localGit)), {
    code: "branch_delete_unconfirmed",
    message: `Remote branch ${BRANCH} still exists after deletion.`,
  });

  assert.equal(callsNamed(client, "getBranchRef").length, LOOKS_WHEN_NEVER_GONE);
  assert.deepEqual(client.waitDurations, WAITS_WHEN_NEVER_GONE);
  assert.equal(callsNamed(client, "deleteBranchRef").length, 1);
  assert.equal(localGit.calls.length, 0);
});

test("a branch gone on the last allowed look is deleted", async () => {
  const localGit = createFixtureLocalGit();
  const client = new FixtureClient({
    refs: [...Array.from({ length: LOOKS_WHEN_NEVER_GONE - 1 }, () => STILL_THERE), null],
  });

  const result = await cleanupTrustedBranch(client, cleanupOf(localGit));

  assert.equal(result.branch, "deleted");
  assert.deepEqual(client.waitDurations, WAITS_WHEN_NEVER_GONE);
  assert.deepEqual(localGit.calls, LOCAL_CLEANUP);
});

test("a branch that moves to another commit while the helper waits stops with branch_ref_changed", async () => {
  const localGit = createFixtureLocalGit();
  const client = new FixtureClient({ refs: [STILL_THERE, STILL_THERE, MOVED_ON] });

  await assert.rejects(cleanupTrustedBranch(client, cleanupOf(localGit)), { code: "branch_ref_changed" });

  assert.deepEqual(client.waitDurations, ONE_WAIT);
  assert.equal(localGit.calls.length, 0);
});

test("a delete that fails and leaves the branch in place raises its error after one look and no wait", async () => {
  const localGit = createFixtureLocalGit();
  const failure = new Error("remote branch delete failed");
  const client = new FixtureClient({ deleteBranchError: failure, refs: [STILL_THERE] });

  await assert.rejects(cleanupTrustedBranch(client, cleanupOf(localGit)), failure);

  assert.equal(callsNamed(client, "getBranchRef").length, LOOKS_WHEN_DELETE_FAILED);
  assert.deepEqual(client.waitDurations, []);
  assert.equal(localGit.calls.length, 0);
});

test("a branch already gone is reported as already_absent without a delete or a wait", async () => {
  const client = new FixtureClient({ refs: [null] });

  const result = await cleanupTrustedBranch(client, cleanupOf(createFixtureLocalGit()));

  assert.equal(result.branch, "already_absent");
  assert.equal(callsNamed(client, "deleteBranchRef").length, 0);
  assert.deepEqual(client.waitDurations, []);
});

test("a dry run deletes nothing and waits for nothing", async () => {
  const client = new FixtureClient({ refs: [STILL_THERE] });

  const result = await cleanupTrustedBranch(client, { ...cleanupOf(createFixtureLocalGit()), dryRun: true });

  assert.equal(result.branch, "would_delete");
  assert.equal(callsNamed(client, "deleteBranchRef").length, 0);
  assert.deepEqual(client.waitDurations, []);
});

test("complete-pr ends in success when GitHub still shows the deleted branch on the first look", async () => {
  const localGit = createFixtureLocalGit();
  const client = new FixtureClient({ pulls: mergingPulls(), refs: [STILL_THERE, STILL_THERE, null] });

  const result = await completePullRequest(client, { ...immediateOptions, localGit });

  assert.equal(result.branch, "deleted");
  assert.deepEqual(client.waitDurations, ONE_WAIT);
  assert.deepEqual(localGit.calls, LOCAL_CLEANUP);
});

test("complete-pr stops after the merge when the branch is still there on every look", async () => {
  const localGit = createFixtureLocalGit();
  const client = new FixtureClient({ pulls: mergingPulls(), refs: [STILL_THERE] });

  await assert.rejects(completePullRequest(client, { ...immediateOptions, localGit }), {
    code: "branch_delete_unconfirmed",
    message: `Remote branch ${BRANCH} still exists after deletion.`,
  });

  assert.deepEqual(client.waitDurations, WAITS_WHEN_NEVER_GONE);
  assert.equal(localGit.calls.length, 0);
});

test("merged recovery waits the same way after it deletes the branch", async () => {
  const localGit = createFixtureLocalGit();
  const client = new FixtureClient({ pulls: [mergedPull()], refs: [STILL_THERE, STILL_THERE, null] });

  const result = await recoverMergedPullRequest(client, { ...immediateOptions, localGit });

  assert.equal(result.branch, "deleted");
  assert.deepEqual(client.waitDurations, ONE_WAIT);
  assert.deepEqual(localGit.calls, LOCAL_CLEANUP);
});

// A branch that GitHub still shows for a moment after complete-pr deleted it, in the merge and in merged recovery.
import assert from "node:assert/strict";
import test from "node:test";
import { completePullRequest } from "./complete-pr.mjs";
import { createFixtureLocalGit, immediateOptions } from "./complete-pr.test-support.mjs";
import {
  BRANCH,
  FIVE_WAITS,
  LOCAL_CLEANUP,
  ONE_WAIT,
  STILL_THERE,
  WaitRecordingClient,
} from "./harness/branch-cleanup.mjs";
import { mergedPull, mergingPulls } from "./harness/merge-recording.mjs";
import { recoverMergedPullRequest } from "./merged-recovery.mjs";

test("complete-pr ends in success when GitHub still shows the deleted branch on the first look", async () => {
  const localGit = createFixtureLocalGit();
  const client = new WaitRecordingClient({ pulls: mergingPulls(), refs: [STILL_THERE, STILL_THERE, null] });

  const result = await completePullRequest(client, { ...immediateOptions, localGit });

  assert.equal(result.branch, "deleted");
  assert.deepEqual(client.waitDurations, ONE_WAIT);
  assert.deepEqual(localGit.calls, LOCAL_CLEANUP);
});

test("complete-pr stops after the merge when the branch is still there on every look", async () => {
  const localGit = createFixtureLocalGit();
  const client = new WaitRecordingClient({ pulls: mergingPulls(), refs: [STILL_THERE] });

  await assert.rejects(completePullRequest(client, { ...immediateOptions, localGit }), {
    code: "branch_delete_unconfirmed",
    message: `Remote branch ${BRANCH} still exists after deletion.`,
  });

  assert.deepEqual(client.waitDurations, FIVE_WAITS);
  assert.equal(localGit.calls.length, 0);
});

test("merged recovery waits the same way after it deletes the branch", async () => {
  const localGit = createFixtureLocalGit();
  const client = new WaitRecordingClient({ pulls: [mergedPull()], refs: [STILL_THERE, STILL_THERE, null] });

  const result = await recoverMergedPullRequest(client, { ...immediateOptions, localGit });

  assert.equal(result.branch, "deleted");
  assert.deepEqual(client.waitDurations, ONE_WAIT);
  assert.deepEqual(localGit.calls, LOCAL_CLEANUP);
});

// The completion record after a merge: written before the branch cleanup, on the merge and on merged recovery.
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { completePullRequest } from "./complete-pr.mjs";
import { createFixtureLocalGit, FixtureClient, immediateOptions, pull } from "./complete-pr.test-support.mjs";
import { recoverMergedPullRequest } from "./merged-recovery.mjs";

const RECORDED = { records: [{ issue: 24, action: "posted" }] };
const MERGE = {
  linkedIssues: [{ number: 24, repository: "owner/repo", state: "CLOSED", url: "issue" }],
  mergeCommitSha: "merge-1",
  pullNumber: 24,
  trustedHead: "head-1",
};
// The stop names the merge commit and keeps the recorder's own reason.
const RECORD_FAILURE = /merge-1.*duplicate completion evidence/u;

const mergedPull = () => pull({ isDraft: false, mergeCommitSha: "merge-1", state: "MERGED" });

// Open ready reads until the merge, then the merged state, as in the pre-mutation gate's rerun case.
function mergingPulls() {
  return [pull({ isDraft: false }), pull({ isDraft: false }), pull({ isDraft: false }), mergedPull()];
}

// Notes each merge it records and whether the remote branch was already deleted at that moment.
function spyRecorder(client, outcome) {
  const seen = [];
  return {
    seen,
    record: (merge) => {
      seen.push({ merge, cleanedUp: client.calls.some(([name]) => name === "deleteBranchRef") });
      return outcome();
    },
  };
}

function routeOptions(completion, extra = {}) {
  return { ...immediateOptions, completion, localGit: createFixtureLocalGit(), ...extra };
}

function callsNamed(client, callName) {
  return client.calls.filter(([name]) => name === callName);
}

test("the merge records completion before it deletes the branch", async () => {
  const client = new FixtureClient({ pulls: mergingPulls() });
  const completion = spyRecorder(client, () => RECORDED);

  const result = await completePullRequest(client, routeOptions(completion));

  assert.deepEqual(completion.seen, [{ merge: MERGE, cleanedUp: false }]);
  assert.deepEqual(result.completion, RECORDED);
  assert.equal(result.branch, "deleted");
});

test("a failed record stops after the merge and keeps the branch", async () => {
  const client = new FixtureClient({ pulls: mergingPulls() });
  const completion = spyRecorder(client, () => {
    throw new Error("issue #24 has duplicate completion evidence");
  });

  await assert.rejects(completePullRequest(client, routeOptions(completion)), {
    code: "completion_record_failed",
    message: RECORD_FAILURE,
  });
  assert.equal(callsNamed(client, "mergePullRequest").length, 1);
  assert.deepEqual(callsNamed(client, "deleteBranchRef"), []);
});

test("the merge stops before any GitHub read when no delivery route is named", async () => {
  const client = new FixtureClient({ pulls: mergingPulls() });

  await assert.rejects(completePullRequest(client, routeOptions(null)), { code: "completion_route_missing" });
  assert.deepEqual(client.calls, []);
});

test("a pull request that closes no issue merges with no record and no recorder", async () => {
  const client = new FixtureClient({ issues: [[]], pulls: mergingPulls() });

  const result = await completePullRequest(client, routeOptions(null, { noLinkedIssue: true }));

  assert.deepEqual(result.completion, { records: [] });
});

test("merged recovery records completion before it deletes the branch", async () => {
  const client = new FixtureClient({ pulls: [mergedPull()], refs: [{ sha: "head-1" }, null] });
  const completion = spyRecorder(client, () => RECORDED);

  const result = await recoverMergedPullRequest(client, routeOptions(completion));

  assert.deepEqual(completion.seen, [{ merge: MERGE, cleanedUp: false }]);
  assert.deepEqual(result.completion, RECORDED);
  assert.equal(result.branch, "deleted");
});

test("a merged recovery dry run records nothing", async () => {
  const client = new FixtureClient({ pulls: [mergedPull()], refs: [{ sha: "head-1" }, null] });
  const completion = spyRecorder(client, () => RECORDED);

  const result = await recoverMergedPullRequest(client, routeOptions(completion, { dryRun: true }));

  assert.deepEqual(completion.seen, []);
  assert.deepEqual(result.completion, { records: [], dryRun: true });
});

test("merged recovery stops before any GitHub read when no delivery route is named", async () => {
  const client = new FixtureClient({ pulls: [mergedPull()], refs: [{ sha: "head-1" }, null] });

  await assert.rejects(recoverMergedPullRequest(client, routeOptions(null)), { code: "completion_route_missing" });
  assert.deepEqual(client.calls, []);
});

// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { completePullRequest } from "./complete-pr.mjs";
import { immediateOptions } from "./complete-pr.test-support.mjs";
import { laggingBaseClient } from "./harness/lagging-base-client.mjs";

const liveBaseMergePattern = /guarded merge of head-1 and base-2/;
const syncedMessagePattern = /moved from head-1 to the verified sync head head-2; nothing was merged/;
const staleMergeRefPattern = /merge-old.*head-2/;
const startReadPlusTwoPolls = 3;

const startRefs = [{ kind: "head", ref: "refs/pull/24/head", sha: "head-1" }];
const syncedHeadRef = { kind: "head", ref: "refs/pull/24/head", sha: "head-2" };
const staleMergeRef = { kind: "merge", ref: "refs/pull/24/merge", sha: "merge-old" };
const freshMergeRef = { kind: "merge", ref: "refs/pull/24/merge", sha: "merge-new" };

const commits = {
  "head-2": { parents: ["head-1", "base-2"], sha: "head-2" },
  "merge-old": { parents: ["base-1", "head-1"], sha: "merge-old" },
  "merge-new": { parents: ["base-2", "head-2"], sha: "merge-new" },
};

// The head ref moves to the synced head one read before the merge ref does.
function lagThenCatchUp(overrides = {}) {
  return laggingBaseClient({
    commits,
    pullRefs: [startRefs, [syncedHeadRef, staleMergeRef], [syncedHeadRef, freshMergeRef]],
    ...overrides,
  });
}

function callCount(client, name) {
  return client.calls.filter(([callName]) => callName === name).length;
}

test("a merge ref that lags the synced head ends in branch_synced after the parent check", async () => {
  const client = lagThenCatchUp();

  await assert.rejects(completePullRequest(client, immediateOptions), {
    code: "branch_synced",
    message: syncedMessagePattern,
  });
  assert.equal(callCount(client, "getPullRequestRefs"), startReadPlusTwoPolls);
  assert.equal(callCount(client, "mergePullRequest"), 0);
});

test("a merge ref that never names the synced head stops with head_merge_ref_mismatch", async () => {
  const client = lagThenCatchUp({ pullRefs: [startRefs, [syncedHeadRef, staleMergeRef]] });

  await assert.rejects(completePullRequest(client, { ...immediateOptions, headPollLimit: 2 }), {
    code: "head_merge_ref_mismatch",
    message: staleMergeRefPattern,
  });
  assert.equal(callCount(client, "getPullRequestRefs"), startReadPlusTwoPolls);
  assert.equal(callCount(client, "mergePullRequest"), 0);
});

test("an update commit that is not the guarded merge stops after the merge ref catches up", async () => {
  const client = lagThenCatchUp({
    commits: { ...commits, "head-2": { parents: ["head-1", "base-1"], sha: "head-2" } },
  });

  await assert.rejects(completePullRequest(client, immediateOptions), {
    code: "untrusted_base_update",
    message: liveBaseMergePattern,
  });
  assert.equal(callCount(client, "getPullRequestRefs"), startReadPlusTwoPolls);
});

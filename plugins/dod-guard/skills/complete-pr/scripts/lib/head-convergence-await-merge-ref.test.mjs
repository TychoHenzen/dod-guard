// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { FixtureClient, pull } from "./complete-pr.test-support.mjs";
import { waitForHeadConvergence } from "./head-convergence.mjs";

const headRef = { kind: "head", ref: "refs/pull/24/head", sha: "head-2" };
const staleMergeRef = { kind: "merge", ref: "refs/pull/24/merge", sha: "merge-old" };
const freshMergeRef = { kind: "merge", ref: "refs/pull/24/merge", sha: "merge-new" };
const pollLimit = 3;
const staleMergeRefMessage = /merge-old.*head-2/;

function mergeRefClient(pullRefs) {
  return new FixtureClient({
    commits: {
      "merge-old": { parents: ["base-1", "head-1"], sha: "merge-old" },
      "merge-new": { parents: ["base-2", "head-2"], sha: "merge-new" },
    },
    pulls: [pull({ headSha: "head-2", isDraft: false })],
    pullRefs,
    sourceRefs: [{ sha: "head-2" }],
  });
}

function awaitMergeRef(client, headPollLimit) {
  return waitForHeadConvergence(client, {
    awaitMergeRef: true,
    expectedHead: "head-2",
    initialPullRequest: pull({ headSha: "head-2", isDraft: false }),
    options: { headPollLimit, pollMs: 0 },
    repository: client.repositoryDetails,
  });
}

function callCount(client, name) {
  return client.calls.filter(([callName]) => callName === name).length;
}

test("awaitMergeRef polls again while only the merge ref lags a converged head", async () => {
  const client = mergeRefClient([
    [headRef, staleMergeRef],
    [headRef, freshMergeRef],
  ]);

  const result = await awaitMergeRef(client, pollLimit);

  assert.equal(result.headSha, "head-2");
  assert.equal(callCount(client, "getPullRequestRefs"), 2);
  assert.equal(callCount(client, "wait"), 1);
});

test("awaitMergeRef stops with head_merge_ref_mismatch when the merge ref never names the head", async () => {
  const client = mergeRefClient([[headRef, staleMergeRef]]);

  await assert.rejects(awaitMergeRef(client, pollLimit), {
    code: "head_merge_ref_mismatch",
    message: staleMergeRefMessage,
  });
  assert.equal(callCount(client, "getPullRequestRefs"), pollLimit);
  assert.equal(callCount(client, "wait"), 2);
});

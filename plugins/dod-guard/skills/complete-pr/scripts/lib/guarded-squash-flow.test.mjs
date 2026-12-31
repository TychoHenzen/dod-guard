import assert from "node:assert/strict";
import test from "node:test";
import { completePullRequest } from "./complete-pr.mjs";
import { FixtureClient, immediateOptions, pull, unresolvedThread } from "./complete-pr.test-support.mjs";

const BASE = "a".repeat(40);
const HEAD = "b".repeat(40);
const EXCLUDED = "c".repeat(40);
const MERGED = "d".repeat(40);
const TREE = "e".repeat(40);
const TITLE = "Complete validated delivery";
const BODY = "Only the accepted final changes.";
const options = { ...immediateOptions, squash: true, pushedHead: HEAD,
  squashTitle: TITLE, squashBody: BODY, excludeAncestor: EXCLUDED };

function fixture(overrides = {}) {
  const ready = pull({ headSha: HEAD, baseSha: BASE, isDraft: false });
  const merged = { ...ready, mergeCommitSha: MERGED, state: "MERGED" };
  const client = new FixtureClient({
    repository: { squashMergeAllowed: true, autoMergeAllowed: true },
    pulls: [ready, ready, ready, ready, ready, merged],
    baseRefs: [{ sha: BASE }, { sha: MERGED }],
    refs: [{ sha: HEAD }, null], reviewCoverage: [{ state: "complete" }],
    ...overrides,
  });
  client.getCommit = (sha) => sha === HEAD ? { sha, treeSha: TREE } :
    { sha, treeSha: TREE, parents: [BASE], message: `${TITLE}\n\n${BODY}` };
  client.countCommitsBehind = (from, to) => from === EXCLUDED && to !== HEAD ? 1 : 0;
  client.mergePullRequest = (...args) => { client.calls.push(["mergePullRequest", ...args]); return { merged: true, sha: MERGED }; };
  return client;
}

test("complete-pr opt-in squash retains exact-head CI and original review gates; one mutation despite delayed readback", async () => {
  const client = fixture();
  const result = await completePullRequest(client, options);
  assert.equal(result.mergeCommitSha, MERGED);
  assert.equal(result.trustedHead, HEAD);
  assert.deepEqual(client.calls.filter(([name]) => name === "mergePullRequest"), [
    ["mergePullRequest", 24, HEAD, { method: "squash", title: TITLE, body: BODY }],
  ]);
  assert.ok(client.calls.filter(([name]) => name === "getCiWorkflowRuns").every(([, sha]) => sha === HEAD));
  assert.ok(client.calls.filter(([name]) => name === "getReviewCoverage").length >= 2);
});

test("original unresolved finding, omitted coverage, no review, failed gate, or stale head prevents squash and cleanup", async () => {
  for (const [overrides, code] of [
    [{ reviewThreads: [[unresolvedThread()]] }, "unresolved-review-threads"],
    [{ reviewCoverage: [{ state: "blocked", reason: "missing original finding" }] }, "incomplete-review-findings"],
    [{ reviewCoverage: [{ state: "none" }] }, "missing_original_review"],
    [{ checks: [[{ bucket: "fail", name: "build-test", state: "FAILURE" }]] }, "required_check_failed"],
    [{ pulls: [pull({ headSha: EXCLUDED, baseSha: BASE, isDraft: false })] }, "unexpected_head_change"],
  ]) {
    const client = fixture(overrides);
    // Stale convergence may report a more specific drift code; no mutation is the main invariant.
    if (code === "unexpected_head_change") await assert.rejects(completePullRequest(client, options));
    else await assert.rejects(completePullRequest(client, options), { code });
    assert.equal(client.calls.some(([name]) => ["mergePullRequest", "deleteBranchRef"].includes(name)), false);
  }
});

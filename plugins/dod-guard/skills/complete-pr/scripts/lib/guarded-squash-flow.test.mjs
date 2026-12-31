import assert from "node:assert/strict";
import test from "node:test";
import { parseArguments } from "./cli-args.mjs";
import { completePullRequest } from "./complete-pr.mjs";
import { FixtureClient, immediateOptions, pull, unresolvedThread } from "./complete-pr.test-support.mjs";

import { BASE, BODY, EXCLUDED, HEAD, MERGED, TITLE, TREE } from "./harness/squash-fixture.mjs";

const options = {
  ...immediateOptions,
  squash: true,
  pushedHead: HEAD,
  squashTitle: TITLE,
  squashBody: BODY,
  excludeAncestor: EXCLUDED,
};

function fixture(overrides = {}) {
  const ready = pull({ headSha: HEAD, baseSha: BASE, isDraft: false });
  const merged = { ...ready, mergeCommitSha: MERGED, state: "MERGED" };
  const client = new FixtureClient({
    repository: { squashMergeAllowed: true, autoMergeAllowed: true },
    pulls: [ready, ready, ready, ready, ready, merged],
    baseRefs: [{ sha: BASE }, { sha: MERGED }],
    refs: [{ sha: HEAD }, null],
    reviewCoverage: [{ state: "complete" }],
    ...overrides,
  });
  client.getCommit = (sha) =>
    sha === HEAD ? { sha, treeSha: TREE } : { sha, treeSha: TREE, parents: [BASE], message: `${TITLE}\n\n${BODY}` };
  client.countCommitsBehind = (from, to) => (from === EXCLUDED && to !== HEAD ? 1 : 0);
  client.mergePullRequest = (...args) => {
    client.calls.push(["mergePullRequest", ...args]);
    return { merged: true, sha: MERGED };
  };
  return client;
}

test("squash keeps CI and original review gates; one mutation despite delayed readback", async () => {
  const client = fixture();
  const result = await completePullRequest(client, options);
  assert.equal(result.mergeCommitSha, MERGED);
  assert.equal(result.trustedHead, HEAD);
  assert.deepEqual(
    client.calls.filter(([name]) => name === "mergePullRequest"),
    [["mergePullRequest", 24, HEAD, { method: "squash", title: TITLE, body: BODY }]],
  );
  assert.ok(client.calls.filter(([name]) => name === "getCiWorkflowRuns").every(([, sha]) => sha === HEAD));
  assert.ok(client.calls.filter(([name]) => name === "getReviewCoverage").length >= 2);
});

test("unresolved or omitted findings, missing review, failed checks or stale head prevent merge", async () => {
  for (const [overrides, code] of [
    [{ reviewThreads: [[unresolvedThread()]] }, "unresolved-review-threads"],
    [{ reviewCoverage: [{ state: "blocked", reason: "missing original finding" }] }, "incomplete-review-findings"],
    [{ reviewCoverage: [{ state: "legacy" }] }, "incomplete-review-findings"],
    [{ reviewCoverage: [{ state: "none" }] }, "missing_original_review"],
    [{ checks: [[{ bucket: "fail", name: "build-test", state: "FAILURE" }]] }, "required_check_failed"],
    [{ pulls: [pull({ headSha: EXCLUDED, baseSha: BASE, isDraft: false })] }, "unexpected_head_change"],
  ]) {
    const client = fixture(overrides);
    // Stale convergence may report a more specific drift code; no mutation is the main invariant.
    const expected = code === "unexpected_head_change" ? undefined : { code };
    await assert.rejects(completePullRequest(client, options), expected);
    assert.equal(
      client.calls.some(([name]) => ["mergePullRequest", "deleteBranchRef"].includes(name)),
      false,
    );
  }
});

test("accepts an explicit squash only for normal completion", () => {
  const target = ["owner/repo", "24"];
  const accepted = [...target, "--pushed-head", HEAD];
  const flags = ["--squash", "--squash-title", TITLE, "--squash-body", BODY, "--exclude-ancestor", EXCLUDED];
  assert.equal(parseArguments([...accepted, "--ordinary", ...flags]).squash, true);
  assert.equal(parseArguments([...accepted, "--ordinary", "--squash"]), null);
  assert.equal(parseArguments([...target, "--recover-merged", "--ordinary", "--squash"]), null);
});

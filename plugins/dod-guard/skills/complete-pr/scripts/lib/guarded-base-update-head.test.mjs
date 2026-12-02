// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { completePullRequest } from "./complete-pr.mjs";
import { FixtureClient, immediateOptions, passingChecks, pendingChecks, pull } from "./complete-pr.test-support.mjs";

test("rejects an update commit that is not the observed head and base merge", async () => {
  const client = new FixtureClient({
    checks: [pendingChecks],
    commits: { "head-2": { parents: ["head-1", "other-base"], sha: "head-2" } },
    pulls: [
      pull(),
      pull({ isDraft: false }),
      pull({ isDraft: false }),
      pull({ isDraft: false, mergeState: "BEHIND" }),
      pull({ headSha: "head-2", isDraft: false }),
    ],
  });

  await assert.rejects(completePullRequest(client, immediateOptions), { code: "untrusted_base_update" });
});

test("completePullRequest stops with base_update_timeout when GitHub never publishes the updated head", async () => {
  const ready = pull({ isDraft: false });
  const client = new FixtureClient({
    pulls: [pull(), ready, ready, pull({ isDraft: false, mergeState: "BEHIND" })],
  });

  await assert.rejects(completePullRequest(client, { ...immediateOptions, updatePollLimit: 2 }), {
    code: "base_update_timeout",
  });
  assert.deepEqual(
    client.calls.filter(([name]) => name === "updateBranch"),
    [["updateBranch", 24, "head-1"]],
  );
});

test("a rerun at the synced head merges without another sync", async () => {
  const synced = pull({ baseSha: "base-2", headSha: "head-2", isDraft: false });
  const merged = pull({ headSha: "head-2", isDraft: false, mergeCommitSha: "merge-1", state: "MERGED" });
  const client = new FixtureClient({
    checks: [passingChecks],
    pulls: [synced, synced, synced, merged],
    refs: [{ sha: "head-2" }, null],
  });

  const result = await completePullRequest(client, { ...immediateOptions, pushedHead: "head-2" });

  assert.equal(result.trustedHead, "head-2");
  assert.deepEqual(
    client.calls.filter(([name]) => name === "updateBranch" || name === "mergePullRequest"),
    [["mergePullRequest", 24, "head-2"]],
  );
});

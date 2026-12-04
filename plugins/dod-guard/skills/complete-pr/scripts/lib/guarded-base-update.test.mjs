// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { completePullRequest } from "./complete-pr.mjs";
import { immediateOptions } from "./complete-pr.test-support.mjs";
import { laggingBaseClient } from "./harness/lagging-base-client.mjs";

const liveBaseMergePattern = /guarded merge of head-1 and base-2/;
const syncedMessagePattern = /moved from head-1 to the verified sync head head-2; nothing was merged/;
const rebindRecoveryPattern = /handoff to head-2.*ordinary-proof\.mjs with --head-sha head-2.*--pushed-head head-2/;

test("stops with branch_synced after one verified guarded update and never merges", async () => {
  const client = laggingBaseClient();

  await assert.rejects(completePullRequest(client, immediateOptions), {
    code: "branch_synced",
    message: syncedMessagePattern,
    recovery: rebindRecoveryPattern,
  });
  assert.deepEqual(
    client.calls.filter(([name]) => name === "updateBranch" || name === "getBaseBranchRef"),
    [
      ["getBaseBranchRef", "master"],
      ["updateBranch", 24, "head-1"],
    ],
  );
  assert.equal(
    client.calls.some(([name]) => name === "mergePullRequest"),
    false,
  );
});

test("rejects an update commit whose base parent is only the lagging pull request base", async () => {
  const client = laggingBaseClient({
    commits: { "head-2": { parents: ["head-1", "base-1"], sha: "head-2" } },
  });

  await assert.rejects(completePullRequest(client, immediateOptions), {
    code: "untrusted_base_update",
    message: liveBaseMergePattern,
  });
  assert.equal(
    client.calls.some(([name]) => name === "mergePullRequest"),
    false,
  );
});

test("stops before a branch update when the base branch ref is missing", async () => {
  const client = laggingBaseClient({ baseRefs: [null] });

  await assert.rejects(completePullRequest(client, immediateOptions), { code: "base_branch_missing" });
  assert.equal(
    client.calls.some(([name]) => name === "updateBranch" || name === "mergePullRequest"),
    false,
  );
});

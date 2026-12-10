// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { completePullRequest } from "./complete-pr.mjs";
import { FixtureClient, immediateOptions, pull } from "./complete-pr.test-support.mjs";

const syncedMessagePattern = /moved from head-1 to the verified sync head head-2; nothing was merged/;

// Every required check on head-1 passed. The live base branch is at base-2 while the pull request
// still reports base-1, and GitHub reports the given merge state on every read before any update.
function behindHeadClient({ commitsBehind, mergeState, upToDateRequired }) {
  const ready = pull({ isDraft: false, mergeState });
  const synced = pull({ baseSha: "base-2", headSha: "head-2", isDraft: false });
  let afterLoopRead = [pull({ isDraft: false, mergeCommitSha: "merge-1", state: "MERGED" })];
  if (commitsBehind > 0 && upToDateRequired) {
    afterLoopRead = [synced, synced];
  }
  return new FixtureClient({
    baseRefs: [{ sha: "base-2" }],
    commits: { "head-2": { parents: ["head-1", "base-2"], sha: "head-2" } },
    commitsBehind,
    pulls: [pull({ mergeState }), ready, ready, ready, ...afterLoopRead],
    upToDateRequired,
  });
}

function callsNamed(client, ...names) {
  return client.calls.filter(([name]) => names.includes(name));
}

for (const [example, mergeState] of [
  ["E1", "UNSTABLE"],
  ["E2", "CLEAN"],
]) {
  const reported = mergeState.toLowerCase();
  test(`${example}: syncs and never merges a head missing a base commit that GitHub reports as ${reported}`, async () => {
    const client = behindHeadClient({ commitsBehind: 1, mergeState, upToDateRequired: true });

    await assert.rejects(completePullRequest(client, immediateOptions), {
      code: "branch_synced",
      message: syncedMessagePattern,
    });
    assert.deepEqual(callsNamed(client, "countCommitsBehind", "updateBranch"), [
      ["countCommitsBehind", "base-2", "head-1"],
      ["updateBranch", 24, "head-1"],
    ]);
    assert.deepEqual(callsNamed(client, "mergePullRequest"), []);
  });
}

test("merges an up-to-date head under the up-to-date rule without a sync", async () => {
  const client = behindHeadClient({ commitsBehind: 0, mergeState: "CLEAN", upToDateRequired: true });

  const result = await completePullRequest(client, immediateOptions);

  assert.equal(result.mergeCommitSha, "merge-1");
  assert.deepEqual(callsNamed(client, "countCommitsBehind", "updateBranch", "mergePullRequest"), [
    ["countCommitsBehind", "base-2", "head-1"],
    ["mergePullRequest", 24, "head-1"],
  ]);
});

test("a base without the up-to-date rule merges a head that GitHub does not report as behind", async () => {
  const client = behindHeadClient({ commitsBehind: 1, mergeState: "UNSTABLE", upToDateRequired: false });

  const result = await completePullRequest(client, immediateOptions);

  assert.equal(result.mergeCommitSha, "merge-1");
  assert.deepEqual(callsNamed(client, "countCommitsBehind", "updateBranch", "mergePullRequest"), [
    ["mergePullRequest", 24, "head-1"],
  ]);
});

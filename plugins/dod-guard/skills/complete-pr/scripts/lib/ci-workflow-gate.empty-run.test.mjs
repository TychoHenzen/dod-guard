// An empty startup_failure ci.yml run beside a run that did something must not decide the head.
import assert from "node:assert/strict";
import test from "node:test";
import { completePullRequest } from "./complete-pr.mjs";
import { FixtureClient, immediateOptions, pull } from "./complete-pr.test-support.mjs";
import { mergingPulls } from "./complete-pr-flows.test-support.mjs";
import {
  EMPTY_RUN_ID,
  emptyStartupFailure,
  jobCountReads,
  mergeCalls,
  otherRun,
} from "./harness/empty-startup-run.mjs";

test("E1: an empty startup_failure run beside a successful run of the same event does not stop the merge", async () => {
  // The empty run comes first, then last, because GitHub does not promise an order.
  for (const runs of [
    [emptyStartupFailure(), otherRun()],
    [otherRun(), emptyStartupFailure()],
  ]) {
    const client = new FixtureClient({
      pulls: mergingPulls("MERGED"),
      runJobCounts: { [EMPTY_RUN_ID]: 0 },
      workflowRuns: [runs],
    });

    // biome-ignore lint/performance/noAwaitInLoops: Each order needs its own fixture client.
    const result = await completePullRequest(client, immediateOptions);

    assert.equal(result.acceptedHead, "head-1");
    assert.equal(result.mergeCommitSha, "merge-1");
    assert.equal(mergeCalls(client).length, 1);
    // The merge flow lists the runs more than once, and each list asks about the empty run alone.
    const reads = jobCountReads(client);
    assert.ok(reads.length > 0);
    assert.ok(reads.every((runId) => runId === EMPTY_RUN_ID));
  }
});

test("E2: an empty startup_failure run beside a running run reads as pending, then follows that run", async () => {
  const client = new FixtureClient({
    pulls: mergingPulls("MERGED"),
    runJobCounts: { [EMPTY_RUN_ID]: 0 },
    workflowRuns: [
      [emptyStartupFailure(), otherRun({ conclusion: null, status: "in_progress" })],
      [emptyStartupFailure(), otherRun()],
    ],
  });

  const result = await completePullRequest(client, immediateOptions);

  assert.equal(result.acceptedHead, "head-1");
  assert.equal(client.calls.filter(([name]) => name === "wait").length, 1);
  assert.equal(mergeCalls(client).length, 1);
});

test("E2: a run that stays running beside an empty startup_failure run ends as a pending timeout", async () => {
  const client = new FixtureClient({
    pulls: [pull(), pull({ isDraft: false })],
    runJobCounts: { [EMPTY_RUN_ID]: 0 },
    workflowRuns: [[emptyStartupFailure(), otherRun({ conclusion: null, status: "queued" })]],
  });

  await assert.rejects(completePullRequest(client, immediateOptions), { code: "ci_workflow_run_timeout" });
  assert.equal(mergeCalls(client).length, 0);
});

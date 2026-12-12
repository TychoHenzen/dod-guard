// What an empty startup_failure ci.yml run does not change: every other stop on the runs of a head stays.
import assert from "node:assert/strict";
import test from "node:test";
import { completePullRequest } from "./complete-pr.mjs";
import { FixtureClient, immediateOptions, pull } from "./complete-pr.test-support.mjs";
import { headShaField } from "./github-client.test-support.mjs";
import {
  EMPTY_RUN_ID,
  emptyStartupFailure,
  jobCountReads,
  mergeCalls,
  OTHER_RUN_ID,
  otherRun,
} from "./harness/empty-startup-run.mjs";

const RAN_JOBS = 3;

test("an empty startup_failure run does not hide a failed run with jobs beside it", async () => {
  const client = new FixtureClient({
    pulls: [pull(), pull({ isDraft: false })],
    runJobCounts: { [EMPTY_RUN_ID]: 0 },
    workflowRuns: [[emptyStartupFailure(), otherRun({ conclusion: "failure" })]],
  });

  await assert.rejects(completePullRequest(client, immediateOptions), { code: "ci_workflow_failed" });
  assert.equal(mergeCalls(client).length, 0);
});

test("two runs of one event that both ran jobs still stop as duplicates, with no job read", async () => {
  const client = new FixtureClient({
    pulls: [pull(), pull({ isDraft: false })],
    workflowRuns: [[otherRun({ conclusion: "failure", id: EMPTY_RUN_ID }), otherRun()]],
  });

  await assert.rejects(completePullRequest(client, immediateOptions), { code: "duplicate_ci_workflow_run" });
  assert.deepEqual(jobCountReads(client), []);
  assert.equal(mergeCalls(client).length, 0);
});

test("a startup_failure run that ran jobs counts as a real run, so two runs still stop as duplicates", async () => {
  const client = new FixtureClient({
    pulls: [pull(), pull({ isDraft: false })],
    runJobCounts: { [EMPTY_RUN_ID]: RAN_JOBS },
    workflowRuns: [[emptyStartupFailure(), otherRun()]],
  });

  await assert.rejects(completePullRequest(client, immediateOptions), { code: "duplicate_ci_workflow_run" });
  assert.deepEqual(jobCountReads(client), [EMPTY_RUN_ID]);
  assert.equal(mergeCalls(client).length, 0);
});

test("a head whose only run of an event is an empty startup_failure run still stops as a failed run", async () => {
  const client = new FixtureClient({
    pulls: [pull(), pull({ isDraft: false })],
    workflowRuns: [[emptyStartupFailure(), otherRun({ event: "push" })]],
  });

  await assert.rejects(completePullRequest(client, immediateOptions), { code: "ci_workflow_failed" });
  assert.deepEqual(jobCountReads(client), []);
  assert.equal(mergeCalls(client).length, 0);
});

test("two empty startup_failure runs of one event with nothing beside them still stop as duplicates", async () => {
  const client = new FixtureClient({
    pulls: [pull(), pull({ isDraft: false })],
    runJobCounts: { [EMPTY_RUN_ID]: 0, [OTHER_RUN_ID]: 0 },
    workflowRuns: [[emptyStartupFailure(), emptyStartupFailure({ id: OTHER_RUN_ID })]],
  });

  await assert.rejects(completePullRequest(client, immediateOptions), { code: "duplicate_ci_workflow_run" });
  assert.equal(mergeCalls(client).length, 0);
});

test("an empty startup_failure run does not excuse a stale or non-ci.yml run beside it", async () => {
  const cases = [
    { code: "stale_ci_workflow_run", other: otherRun({ [headShaField]: "old-head" }) },
    { code: "unrelated_ci_workflow_run", other: otherRun({ path: ".github/workflows/other.yml@refs/heads/main" }) },
  ];

  for (const { code, other } of cases) {
    const client = new FixtureClient({
      pulls: [pull(), pull({ isDraft: false })],
      runJobCounts: { [EMPTY_RUN_ID]: 0 },
      workflowRuns: [[emptyStartupFailure(), other]],
    });

    // biome-ignore lint/performance/noAwaitInLoops: Each case must finish its own fixture before the next starts.
    await assert.rejects(completePullRequest(client, immediateOptions), { code });
    assert.equal(mergeCalls(client).length, 0);
  }
});

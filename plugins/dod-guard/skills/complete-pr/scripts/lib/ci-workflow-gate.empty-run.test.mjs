// An empty startup_failure ci.yml run beside a run that did something must not decide the head.
import assert from "node:assert/strict";
import test from "node:test";
import { completePullRequest } from "./complete-pr.mjs";
import { FixtureClient, immediateOptions, pull } from "./complete-pr.test-support.mjs";
import { mergingPulls } from "./complete-pr-flows.test-support.mjs";
import { headShaField, workflowRun } from "./github-client.test-support.mjs";

// biome-ignore lint/security/noSecrets: Client method name, not a credential.
const JOB_COUNT_CALL = "countCiWorkflowRunJobs";
const EMPTY_RUN_ID = 1;
const OTHER_RUN_ID = 2;
const RAN_JOBS = 3;

function emptyStartupFailure(overrides = {}) {
  return workflowRun("head-1", {
    conclusion: "startup_failure",
    event: "pull_request",
    id: EMPTY_RUN_ID,
    ...overrides,
  });
}

function otherRun(overrides = {}) {
  return workflowRun("head-1", { event: "pull_request", id: OTHER_RUN_ID, ...overrides });
}

function jobCountReads(client) {
  return client.calls.filter(([name]) => name === JOB_COUNT_CALL).map(([, runId]) => runId);
}

function mergeCalls(client) {
  return client.calls.filter(([name]) => name === "mergePullRequest");
}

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

test("E2: an empty startup_failure run beside a running run reads as pending and then follows the running run", async () => {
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

test("E2: an empty startup_failure run beside a run that stays running ends as a pending timeout, not a duplicate", async () => {
  const client = new FixtureClient({
    pulls: [pull(), pull({ isDraft: false })],
    runJobCounts: { [EMPTY_RUN_ID]: 0 },
    workflowRuns: [[emptyStartupFailure(), otherRun({ conclusion: null, status: "queued" })]],
  });

  await assert.rejects(completePullRequest(client, immediateOptions), { code: "ci_workflow_run_timeout" });
  assert.equal(mergeCalls(client).length, 0);
});

test("an empty startup_failure run does not hide a failed run with jobs beside it", async () => {
  const client = new FixtureClient({
    pulls: [pull(), pull({ isDraft: false })],
    runJobCounts: { [EMPTY_RUN_ID]: 0 },
    workflowRuns: [[emptyStartupFailure(), otherRun({ conclusion: "failure" })]],
  });

  await assert.rejects(completePullRequest(client, immediateOptions), { code: "ci_workflow_failed" });
  assert.equal(mergeCalls(client).length, 0);
});

test("two runs of one event that both ran jobs still stop as duplicates, with no job read for a finished run", async () => {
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

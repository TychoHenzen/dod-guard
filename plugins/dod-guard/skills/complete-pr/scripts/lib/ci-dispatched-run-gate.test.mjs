import assert from "node:assert/strict";
import test from "node:test";
import { completePullRequest } from "./complete-pr.mjs";
import { FixtureClient, immediateOptions, pull } from "./complete-pr.test-support.mjs";
import { workflowRun } from "./github-client.test-support.mjs";
import { calls, clientWith, GATE_CALL, HAND_RUN_ID, handStartedRun, job } from "./harness/dispatched-run-fixtures.mjs";

const SKIPPED_QUALITY_GUARD_STOP = {
  code: "required_check_skipped_by_dispatch",
  message: /Required check quality-guard was skipped by the hand-started ci\.yml run, so it never ran at head head-1/,
  recovery: /needs a pull_request run of ci\.yml/,
};
const SKIPPED_BOTH_CHECKS_MESSAGE =
  /Required checks build-test, quality-guard were skipped by the hand-started ci\.yml run, so they never/;
const RUN_WITHOUT_ID_MESSAGE = /hand-started ci\.yml run without an id for head-1/;
const skippedQualityGuard = [job(HAND_RUN_ID, "build-test"), job(HAND_RUN_ID, "quality-guard", "skipped")];

test("E1: stops before the merge when complete-pr's own hand-started run skips a required check", async () => {
  // The head has no run, so complete-pr starts one, and the second list shows it as passed.
  const client = clientWith({ workflowRuns: [[], [handStartedRun]], checkRuns: skippedQualityGuard });

  await assert.rejects(completePullRequest(client, immediateOptions), SKIPPED_QUALITY_GUARD_STOP);

  assert.deepEqual(calls(client, "dispatch"), [["dispatch", "codex/24-complete-pr"]]);
  assert.equal(calls(client, "mergePullRequest").length, 0);
  assert.equal(calls(client, "enableRepositoryAutoMerge").length, 0);
});

test("E2: stops before the merge when an earlier hand-started run skipped a required check", async () => {
  const client = clientWith({ workflowRuns: [[handStartedRun]], checkRuns: skippedQualityGuard });

  await assert.rejects(completePullRequest(client, immediateOptions), SKIPPED_QUALITY_GUARD_STOP);

  assert.equal(calls(client, "dispatch").length, 0);
  assert.equal(calls(client, "mergePullRequest").length, 0);
  assert.equal(calls(client, "enableRepositoryAutoMerge").length, 0);
});

test("names every skipped check when a hand-started run skipped more than one", async () => {
  const checkRuns = [job(HAND_RUN_ID, "build-test", "skipped"), job(HAND_RUN_ID, "quality-guard", "skipped")];
  const client = clientWith({ workflowRuns: [[handStartedRun]], checkRuns });

  await assert.rejects(completePullRequest(client, immediateOptions), {
    code: "required_check_skipped_by_dispatch",
    message: SKIPPED_BOTH_CHECKS_MESSAGE,
  });
});

test("stops on a hand-started run that GitHub lists without an id, because its jobs cannot be tied to it", async () => {
  const client = new FixtureClient({
    workflowRuns: [[{ ...handStartedRun, id: undefined }]],
    pulls: [pull(), pull({ isDraft: false })],
  });

  await assert.rejects(completePullRequest(client, immediateOptions), {
    code: "unknown_ci_workflow_state",
    message: RUN_WITHOUT_ID_MESSAGE,
  });
  assert.equal(calls(client, GATE_CALL).length, 0);
});

test("reads no required checks for the gate while a hand-started run is still pending", async () => {
  const pendingRun = { ...handStartedRun, conclusion: null, status: "in_progress" };
  const client = new FixtureClient({ workflowRuns: [[pendingRun]], pulls: [pull(), pull({ isDraft: false })] });

  await assert.rejects(completePullRequest(client, immediateOptions), { code: "ci_workflow_run_timeout" });
  assert.equal(calls(client, GATE_CALL).length, 0);
});

test("Keeps: a stale run and two hand-started runs still stop before the gate reads checks", async () => {
  const stale = workflowRun("old-head", { event: "workflow_dispatch", id: HAND_RUN_ID });
  const duplicates = [handStartedRun, workflowRun("head-1", { event: "workflow_dispatch", id: 3 })];
  const cases = [
    { code: "stale_ci_workflow_run", runs: [stale] },
    { code: "duplicate_ci_workflow_run", runs: duplicates },
  ];

  for (const { code, runs } of cases) {
    const client = new FixtureClient({ workflowRuns: [runs], pulls: [pull(), pull({ isDraft: false })] });

    // biome-ignore lint/performance/noAwaitInLoops: Each case must finish its own fixture before the next starts.
    await assert.rejects(completePullRequest(client, immediateOptions), { code });
    assert.equal(calls(client, GATE_CALL).length, 0);
  }
});

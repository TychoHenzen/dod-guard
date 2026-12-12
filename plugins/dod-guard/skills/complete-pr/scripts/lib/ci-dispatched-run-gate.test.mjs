import assert from "node:assert/strict";
import test from "node:test";
import { completePullRequest } from "./complete-pr.mjs";
import { FixtureClient, immediateOptions, pull } from "./complete-pr.test-support.mjs";
import { mergingPulls, restChecksReader, restSkippedChecksReader } from "./complete-pr-flows.test-support.mjs";
import { actionsCheckRun, okResponse, workflowRun } from "./github-client.test-support.mjs";

// biome-ignore lint/security/noSecrets: Client method name, not a credential.
const GATE_CALL = "getRequiredChecksSkippedByRuns";
const NEEDS_PULL_REQUEST_RUN = /needs a pull_request run of ci\.yml/;
const SKIPPED_QUALITY_GUARD_STOP = {
  code: "required_check_skipped_by_dispatch",
  message: /Required check quality-guard was skipped by the hand-started ci\.yml run, so it never ran at head head-1/,
  recovery: NEEDS_PULL_REQUEST_RUN,
};
const SKIPPED_BOTH_CHECKS_MESSAGE =
  /Required checks build-test, quality-guard were skipped by the hand-started ci\.yml run, so they never/;
const RUN_WITHOUT_ID_MESSAGE = /hand-started ci\.yml run without an id for head-1/;

const PULL_RUN_ID = 1;
const HAND_RUN_ID = 2;
const pullRequestRun = workflowRun("head-1", { event: "pull_request", id: PULL_RUN_ID });
const handStartedRun = workflowRun("head-1", { event: "workflow_dispatch", id: HAND_RUN_ID });

// The base branch requires build-test and quality-guard, both from GitHub Actions.
const protection = okResponse(
  JSON.stringify({
    checks: [
      // biome-ignore lint/style/useNamingConvention: object keys mirror the GitHub REST field names.
      { app_id: 15_368, context: "build-test" },
      // biome-ignore lint/style/useNamingConvention: object keys mirror the GitHub REST field names.
      { app_id: 15_368, context: "quality-guard" },
    ],
  }),
);

const CHECK_RUN_ID_OFFSETS = { "build-test": 1, "quality-guard": 2 };

// One job's check run from the workflow run runId. The check run id orders repeated runs of one job.
function job(runId, name, conclusion = "success") {
  return actionsCheckRun(runId, { conclusion, id: runId * 10 + CHECK_RUN_ID_OFFSETS[name], name });
}

// A client whose required-check reads go through the real REST readers over the given check runs.
function clientWith({ checkRuns, workflowRuns }) {
  const responses = { checkRuns, protection };
  return new FixtureClient({
    pulls: mergingPulls("MERGED"),
    requiredChecksReader: restChecksReader(responses),
    skippedChecksReader: restSkippedChecksReader(responses),
    workflowRuns,
  });
}

function calls(client, name) {
  return client.calls.filter(([callName]) => callName === name);
}

test("E1: stops before the merge when complete-pr's own hand-started run skips a required check", async () => {
  const client = clientWith({
    // The head has no run, so complete-pr starts one, and the second list shows it as passed.
    workflowRuns: [[], [handStartedRun]],
    checkRuns: [job(HAND_RUN_ID, "build-test"), job(HAND_RUN_ID, "quality-guard", "skipped")],
  });

  await assert.rejects(completePullRequest(client, immediateOptions), SKIPPED_QUALITY_GUARD_STOP);

  assert.deepEqual(calls(client, "dispatch"), [["dispatch", "codex/24-complete-pr"]]);
  assert.equal(calls(client, "mergePullRequest").length, 0);
  assert.equal(calls(client, "enableRepositoryAutoMerge").length, 0);
});

test("E2: stops before the merge when an earlier hand-started run skipped a required check", async () => {
  const client = clientWith({
    workflowRuns: [[handStartedRun]],
    checkRuns: [job(HAND_RUN_ID, "build-test"), job(HAND_RUN_ID, "quality-guard", "skipped")],
  });

  await assert.rejects(completePullRequest(client, immediateOptions), SKIPPED_QUALITY_GUARD_STOP);

  assert.equal(calls(client, "dispatch").length, 0);
  assert.equal(calls(client, "mergePullRequest").length, 0);
  assert.equal(calls(client, "enableRepositoryAutoMerge").length, 0);
});

test("stops with every skipped check named when a hand-started run skipped more than one", async () => {
  const client = clientWith({
    workflowRuns: [[handStartedRun]],
    checkRuns: [job(HAND_RUN_ID, "build-test", "skipped"), job(HAND_RUN_ID, "quality-guard", "skipped")],
  });

  await assert.rejects(completePullRequest(client, immediateOptions), {
    code: "required_check_skipped_by_dispatch",
    message: SKIPPED_BOTH_CHECKS_MESSAGE,
  });
});

test("Keeps: merges on a hand-started run that ran every required check", async () => {
  const client = clientWith({
    workflowRuns: [[handStartedRun]],
    checkRuns: [job(HAND_RUN_ID, "build-test"), job(HAND_RUN_ID, "quality-guard")],
  });

  const result = await completePullRequest(client, immediateOptions);

  assert.equal(result.mergeCommitSha, "merge-1");
  assert.ok(calls(client, GATE_CALL).length > 0);
});

test("Keeps: a check that a pull_request run passed still passes when a hand-started run skipped it", async () => {
  const client = clientWith({
    workflowRuns: [[pullRequestRun, handStartedRun]],
    checkRuns: [
      job(PULL_RUN_ID, "build-test"),
      job(PULL_RUN_ID, "quality-guard"),
      job(HAND_RUN_ID, "build-test"),
      job(HAND_RUN_ID, "quality-guard", "skipped"),
    ],
  });

  const result = await completePullRequest(client, immediateOptions);

  assert.equal(result.mergeCommitSha, "merge-1");
  assert.ok(calls(client, GATE_CALL).length > 0);
});

test("Keeps: a check that only pull_request runs skipped still counts as passing", async () => {
  const client = clientWith({
    workflowRuns: [[pullRequestRun]],
    checkRuns: [job(PULL_RUN_ID, "build-test"), job(PULL_RUN_ID, "quality-guard", "skipped")],
  });

  const result = await completePullRequest(client, immediateOptions);

  assert.equal(result.mergeCommitSha, "merge-1");
  assert.equal(calls(client, GATE_CALL).length, 0);
});

test("Keeps: a check that a pull_request run and a hand-started run both skipped still counts as passing", async () => {
  const client = clientWith({
    workflowRuns: [[pullRequestRun, handStartedRun]],
    checkRuns: [
      job(PULL_RUN_ID, "build-test"),
      job(PULL_RUN_ID, "quality-guard", "skipped"),
      job(HAND_RUN_ID, "build-test"),
      job(HAND_RUN_ID, "quality-guard", "skipped"),
    ],
  });

  const result = await completePullRequest(client, immediateOptions);

  assert.equal(result.mergeCommitSha, "merge-1");
});

test("Keeps: a hand-started run for another head and two hand-started runs still stop before the gate reads checks", async () => {
  const cases = [
    { code: "stale_ci_workflow_run", runs: [workflowRun("old-head", { event: "workflow_dispatch", id: HAND_RUN_ID })] },
    {
      code: "duplicate_ci_workflow_run",
      runs: [handStartedRun, workflowRun("head-1", { event: "workflow_dispatch", id: 3 })],
    },
  ];

  for (const { code, runs } of cases) {
    const client = new FixtureClient({ workflowRuns: [runs], pulls: [pull(), pull({ isDraft: false })] });

    // biome-ignore lint/performance/noAwaitInLoops: Each case must finish its own fixture before the next starts.
    await assert.rejects(completePullRequest(client, immediateOptions), { code });
    assert.equal(calls(client, GATE_CALL).length, 0);
  }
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

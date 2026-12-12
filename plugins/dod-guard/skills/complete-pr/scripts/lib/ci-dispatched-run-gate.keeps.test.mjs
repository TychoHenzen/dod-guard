import assert from "node:assert/strict";
import test from "node:test";
import { completePullRequest } from "./complete-pr.mjs";
import { immediateOptions } from "./complete-pr.test-support.mjs";
import {
  calls,
  clientWith,
  GATE_CALL,
  HAND_RUN_ID,
  handStartedRun,
  job,
  PULL_RUN_ID,
  pullRequestRun,
} from "./harness/dispatched-run-fixtures.mjs";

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

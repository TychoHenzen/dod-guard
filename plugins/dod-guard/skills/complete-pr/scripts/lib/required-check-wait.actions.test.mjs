// Tests for the required-check wait's results the caller acts on: a run stuck in the queue and a glitched job.
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import {
  checkRun,
  createWaitWorld,
  HEAD,
  iso,
  job,
  MINUTE,
  passingChecks,
  START,
  waitIn,
  workflowRun,
} from "./fixtures/required-check-wait-world.mjs";
import { POLL_MS } from "./required-check-wait.mjs";

const PENDING_CHECKS = [checkRun("build-test", "completed", "success"), checkRun("plugin-config", "in_progress")];

test("a run queued more than the limit after created_at is stuck in the queue, even with no jobs", async () => {
  const createdAt = START - 10 * MINUTE;
  const fake = createWaitWorld({ runs: [workflowRun(7, "queued", { createdAt })] });

  const result = await waitIn(fake);

  assert.deepEqual(result, {
    headSha: HEAD,
    result: "stuck_in_queue",
    runId: 7,
    runName: "ci",
    createdAt: iso(createdAt),
    queuedMinutes: 30,
    jobCount: 0,
    checks: [
      { bucket: "unknown", name: "build-test", state: "MISSING" },
      { bucket: "unknown", name: "plugin-config", state: "MISSING" },
    ],
  });
  // Twenty minutes of waiting reach exactly 30 minutes queued, which is not yet more than the limit.
  assert.equal(fake.pauses.length, 41);
});

test("the queue limit is the one the caller passes, and the oldest stuck run is named", async () => {
  const runs = [
    workflowRun(8, "queued", { createdAt: START - 6 * MINUTE }),
    workflowRun(7, "queued", { createdAt: START - 9 * MINUTE }),
  ];
  const fake = createWaitWorld({ runs });

  const result = await waitIn(fake, 5);

  assert.equal(result.result, "stuck_in_queue");
  assert.equal(result.runId, 7);
  assert.deepEqual(fake.pauses, []);
});

test("a job that has a conclusion and every step completed while in_progress on two polls is a glitch", async () => {
  const glitched = job(71, "in_progress", { conclusion: "success", steps: ["completed", "completed"] });
  const fake = createWaitWorld({
    checkRuns: PENDING_CHECKS,
    runs: [workflowRun(7, "in_progress")],
    jobs: { 7: [job(70, "completed", { conclusion: "success", steps: ["completed"] }), glitched] },
  });

  const result = await waitIn(fake);

  assert.deepEqual(
    { result: result.result, runId: result.runId, jobId: result.jobId, jobName: result.jobName },
    { result: "glitched_job", runId: 7, jobId: 71, jobName: "job-71" },
  );
  assert.deepEqual(fake.pauses, [POLL_MS]);
});

test("a job seen glitched on one poll only is not rerun", async () => {
  const fake = createWaitWorld({
    checkRuns: PENDING_CHECKS,
    runs: [workflowRun(7, "in_progress")],
    jobs: { 7: [job(71, "in_progress", { conclusion: "success", steps: ["completed"] })] },
    steps: [
      (world) => {
        world.runs = [workflowRun(7, "completed")];
        world.checkRuns = passingChecks();
      },
    ],
  });

  const result = await waitIn(fake);

  assert.equal(result.result, "finished");
});

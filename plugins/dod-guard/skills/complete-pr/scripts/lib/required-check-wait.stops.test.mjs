// Tests for the required-check wait's stopped results: states that no amount of waiting changes.
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import {
  checkRun,
  createWaitWorld,
  iso,
  job,
  START,
  waitIn,
  workflowRun,
} from "./fixtures/required-check-wait-world.mjs";

test("a base branch that requires no check stops instead of finishing", async () => {
  const fake = createWaitWorld({ runs: [workflowRun(7, "completed")] });
  fake.world.protection = null;

  const result = await waitIn(fake);

  assert.equal(result.result, "stopped");
  assert.equal(result.reason, "no_required_checks");
  assert.deepEqual(result.checks, []);
});

test("a required check from another provider stops with the observed states", async () => {
  const foreign = { ...checkRun("plugin-config", "completed", "success"), app: { id: 1 } };
  const fake = createWaitWorld({
    checkRuns: [checkRun("build-test", "in_progress"), foreign],
    runs: [workflowRun(7, "in_progress")],
    jobs: { 7: [job(70, "in_progress", { steps: ["in_progress"] })] },
  });

  const result = await waitIn(fake);

  assert.equal(result.result, "stopped");
  assert.equal(result.reason, "unsupported_check_state");
  assert.match(result.message, /plugin-config \(PROVIDER_MISMATCH\)/);
  assert.deepEqual(result.runs, [
    {
      id: 7,
      name: "ci",
      status: "in_progress",
      conclusion: null,
      createdAt: iso(START),
      jobs: [{ id: 70, name: "job-70", status: "in_progress", conclusion: null }],
    },
  ]);
});

test("a required check that never ran stops once nothing has been queued or running for the limit", async () => {
  const fake = createWaitWorld({
    checkRuns: [checkRun("build-test", "completed", "success")],
    runs: [workflowRun(7, "completed", { conclusion: "success" })],
  });

  const result = await waitIn(fake, 5);

  assert.equal(result.result, "stopped");
  assert.equal(result.reason, "required_check_never_ran");
  assert.match(result.message, /plugin-config/);
  // Five minutes of 30-second pauses reach the limit at the tenth; the eleventh passes it.
  assert.equal(fake.pauses.length, 11);
});

test("no workflow run at the commit is waited on for the limit, then stops", async () => {
  const fake = createWaitWorld({ runs: [] });

  const result = await waitIn(fake, 1);

  assert.equal(result.reason, "required_check_never_ran");
  assert.equal(fake.pauses.length, 3);
});

// biome-ignore-all lint/style/useNamingConvention: object keys mirror the GitHub REST field names.
// Tests for the required-check wait: finishing, the states it keeps waiting on, and what it reads.
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import {
  checkRun,
  createWaitWorld,
  HEAD,
  job,
  MINUTE,
  OTHER_HEAD,
  passingChecks,
  START,
  waitIn,
  workflowRun,
} from "./fixtures/required-check-wait-world.mjs";
import { POLL_MS } from "./required-check-wait.mjs";

test("every required check terminal finishes at once with each conclusion, a failure included", async () => {
  const checkRuns = [checkRun("build-test", "completed", "success"), checkRun("plugin-config", "completed", "failure")];
  const fake = createWaitWorld({ checkRuns, runs: [workflowRun(7, "completed")] });

  const result = await waitIn(fake);

  assert.deepEqual(result, {
    headSha: HEAD,
    result: "finished",
    checks: [
      { bucket: "pass", name: "build-test", state: "SUCCESS" },
      { bucket: "fail", name: "plugin-config", state: "FAILURE" },
    ],
  });
  assert.deepEqual(fake.pauses, []);
});

function startRun(world) {
  world.runs = [workflowRun(7, "in_progress")];
  world.jobs = { 7: [job(70, "in_progress", { steps: ["completed", "in_progress"] })] };
  world.checkRuns = [checkRun("build-test", "in_progress")];
}

function finishRun(world) {
  world.runs = [workflowRun(7, "completed")];
  world.checkRuns = passingChecks();
}

test("a run with no jobs and no required check run yet is waited on, not finished", async () => {
  const fake = createWaitWorld({ runs: [workflowRun(7, "queued")], steps: [startRun, finishRun] });

  const result = await waitIn(fake);

  assert.equal(result.result, "finished");
  assert.deepEqual(fake.pauses, [POLL_MS, POLL_MS]);
});

test("every read names the waited commit, never the pull request, and a run at another commit is ignored", async () => {
  const fake = createWaitWorld({
    checkRuns: passingChecks(),
    runs: [workflowRun(9, "queued", { createdAt: START - 60 * MINUTE, head_sha: OTHER_HEAD })],
  });

  const result = await waitIn(fake);

  const endpoints = fake.calls.map((args) => args.at(-1));
  assert.equal(result.result, "finished");
  assert.equal(
    endpoints.some((endpoint) => endpoint.includes("/pulls")),
    false,
  );
  for (const endpoint of endpoints.filter((value) => /check-runs|status\?|head_sha/.test(value))) {
    assert.ok(endpoint.includes(HEAD), endpoint);
  }
  assert.equal(
    endpoints.some((endpoint) => endpoint.includes("/runs/9/jobs")),
    false,
  );
});

test("a workflow run with no created_at fails the read instead of waiting forever", async () => {
  const fake = createWaitWorld({ runs: [{ head_sha: HEAD, id: 7, name: "ci", status: "queued" }] });

  await assert.rejects(waitIn(fake), /created_at/);
});

// A run that is running, or queued for 30 minutes or less, is still waited
// on with exit 2, and each call still ends only after its attempt count.
// biome-ignore-all lint/correctness/noNodejsModules: node:test runs the shipped script in Node
import assert from "node:assert/strict";
import { test } from "node:test";
import { EXIT } from "./ci-wait.mjs";
import {
  checkRun,
  checks,
  REPOSITORY,
  restartedRun,
  runMain,
  runs,
  SHA,
  workflowRun,
} from "./harness/ci-wait-support.mjs";

const ARGV = [`--repository=${REPOSITORY}`, `--sha=${SHA}`, "--require=build-test,quality-guard"];
const once = [...ARGV, "--attempts=1"];
const pendingAfter = async (runList) => runMain([checks([]), runs(runList)], once);

test("a run queued exactly 30 minutes is waited on with exit 2 and the PENDING note", async () => {
  const { code, printed } = await pendingAfter([workflowRun(1, "queued", 30)]);
  assert.equal(code, EXIT.pending);
  assert.equal(code, 2);
  assert.ok(printed.at(-1).startsWith("PENDING"));
});

test("a run in progress for 45 minutes is waited on with exit 2", async () => {
  const { code } = await pendingAfter([workflowRun(1, "in_progress", 45)]);
  assert.equal(code, EXIT.pending);
});

test("a run restarted 10 minutes ago is waited on although it was created 2 hours ago", async () => {
  const { code } = await pendingAfter([restartedRun(1, 120, 10)]);
  assert.equal(code, EXIT.pending);
});

test("no workflow run at the commit keeps the required checks not started, exit 2", async () => {
  const { code, printed } = await pendingAfter([]);
  assert.equal(code, EXIT.pending);
  assert.ok(printed.includes("  quality-guard: not started"));
});

test("a young queued run is waited on through every attempt and the call ends after its attempt count", async () => {
  const young = runs([workflowRun(1, "queued", 5)]);
  const responses = [checks([]), young, checks([]), young, checks([]), young];
  const { code, calls, sleeps } = await runMain(responses, [...ARGV, "--attempts=3", "--interval=7"]);
  assert.equal(code, EXIT.pending);
  assert.equal(calls.length, 6);
  assert.deepEqual(sleeps, [7000, 7000]);
});

test("a queued check run for every required name needs no workflow-run read", async () => {
  const queued = [checkRun(1, "queued"), { ...checkRun(2, "queued"), name: "quality-guard" }];
  const { code, calls } = await runMain([checks(queued)], once);
  assert.equal(code, EXIT.pending);
  assert.equal(calls.length, 1);
});

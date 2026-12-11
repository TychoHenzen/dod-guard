// A workflow run stuck in GitHub's queue creates no check run, so the wait
// reads the commit's workflow runs and stops with exit 4 instead of waiting.
// biome-ignore-all lint/correctness/noNodejsModules: node:test runs the shipped script in Node
import assert from "node:assert/strict";
import { test } from "node:test";
import { EXIT } from "./ci-wait.mjs";
import {
  checks,
  minutesAgo,
  REPOSITORY,
  restartedRun,
  runMain,
  runs,
  SHA,
  workflowRun,
} from "./harness/ci-wait-support.mjs";

const PUBLISH_REQUIRE = "--require=build-test,plugin-config,static-analysis,package-integrity,quality-guard";
const ARGV = [`--repository=${REPOSITORY}`, `--sha=${SHA}`, PUBLISH_REQUIRE];
const RUN_ID = 48_674_060_823;

const stuckLine = (printed) => printed.find((line) => line.startsWith("STUCK:"));

test("E1: a run queued 45 minutes with no required check run stops the first attempt with exit 4", async () => {
  const { code, printed, calls, sleeps } = await runMain([checks([]), runs([workflowRun(RUN_ID, "queued", 45)])], ARGV);
  assert.equal(code, EXIT.stuck);
  assert.equal(code, 4);
  assert.deepEqual(calls[1], ["api", `repos/${REPOSITORY}/actions/runs?head_sha=${SHA}&per_page=100`]);
  assert.equal(calls.length, 2);
  assert.deepEqual(sleeps, []);
  assert.ok(printed.includes("attempt 1 of 5"));
  assert.ok(printed.includes("  quality-guard: not started"));
  assert.equal(
    stuckLine(printed),
    `STUCK: workflow run CI (id ${RUN_ID}) has been stuck in GitHub's queue for 45 minutes, since it was created at ` +
      `${minutesAgo(45)}. Waiting does not start it; the publish skill says what to do on exit 4.`,
  );
});

test("a restarted run queued 40 minutes since its restart is stuck again and names both times", async () => {
  const restarted = restartedRun(RUN_ID, 120, 40);
  const { code, printed } = await runMain([checks([]), runs([restarted])], ARGV);
  assert.equal(code, EXIT.stuck);
  const line = stuckLine(printed);
  assert.ok(line.includes(`for 40 minutes, since attempt 2 started at ${minutesAgo(40)}`));
  assert.ok(line.includes(`it was created at ${minutesAgo(120)}`));
});

test("with CI and CodeQL both stuck, the wait names each run on its own STUCK line, longest first", async () => {
  const both = runs([workflowRun(7, "queued", 35), { ...workflowRun(8, "queued", 50), name: "CodeQL" }]);
  const { code, printed } = await runMain([checks([]), both], ARGV);
  assert.equal(code, EXIT.stuck);
  const stuckLines = printed.at(-1).split("\n");
  assert.equal(stuckLines.length, 2);
  assert.ok(
    stuckLines[0].startsWith("STUCK: workflow run CodeQL (id 8) has been stuck in GitHub's queue for 50 minutes"),
  );
  assert.ok(stuckLines[1].startsWith("STUCK: workflow run CI (id 7) has been stuck in GitHub's queue for 35 minutes"));
});

test("a young queued run next to a stuck one is left off the STUCK lines", async () => {
  const mixed = runs([workflowRun(7, "queued", 10), { ...workflowRun(8, "queued", 50), name: "CodeQL" }]);
  const { code, printed } = await runMain([checks([]), mixed], ARGV);
  assert.equal(code, EXIT.stuck);
  assert.deepEqual(
    printed
      .at(-1)
      .split("\n")
      .map((line) => line.slice(0, 32)),
    ["STUCK: workflow run CodeQL (id 8"],
  );
});

test("a stuck run at another commit is dropped, so the wait goes on with exit 2", async () => {
  const other = { ...workflowRun(RUN_ID, "queued", 45), head_sha: "b".repeat(40) };
  const { code } = await runMain([checks([]), runs([other])], [...ARGV, "--attempts=1"]);
  assert.equal(code, EXIT.pending);
});

test("a workflow run with no created_at is a read error with exit 3, not a run that waits forever", async () => {
  const { created_at: _dropped, run_started_at: _alsoDropped, ...shapeless } = workflowRun(RUN_ID, "queued", 45);
  const { code, printed } = await runMain([checks([]), runs([shapeless])], ARGV);
  assert.equal(code, EXIT.usage);
  assert.ok(printed.at(-1).startsWith("read failed: GitHub returned a workflow run without"));
});

test("a stale failed check still exits 1 and never reads the workflow runs", async () => {
  const failed = { id: 1, name: "build-test", status: "completed", conclusion: "failure" };
  const { code, calls } = await runMain([checks([failed])], ARGV);
  assert.equal(code, EXIT.failed);
  assert.equal(calls.length, 1);
});

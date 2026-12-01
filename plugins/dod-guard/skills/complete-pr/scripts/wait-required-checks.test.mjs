// Tests for wait-required-checks.mjs: its arguments, its exit codes and the one JSON object it prints.
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import {
  createWaitWorld,
  HEAD,
  MINUTE,
  passingChecks,
  START,
  workflowRun,
} from "./lib/fixtures/required-check-wait-world.mjs";
import { runCli } from "./wait-required-checks.mjs";

function sink() {
  const chunks = [];
  return { write: (text) => chunks.push(text), text: () => chunks.join("") };
}

async function run(argv, fake) {
  const stdout = sink();
  const stderr = sink();
  const status = await runCli(argv, { ...fake, stdout, stderr });
  const out = stdout.text();
  return { status, json: out ? JSON.parse(out) : null, stderr: stderr.text() };
}

for (const [label, argv] of [
  ["no head", ["--repo=o/r"]],
  ["a short head", ["--repo=o/r", "--head-sha=abc123"]],
  ["no repository", [`--head-sha=${HEAD}`]],
  ["a zero queue limit", ["--repo=o/r", `--head-sha=${HEAD}`, "--queue-limit-minutes=0"]],
  ["a bare word", ["o/r", `--head-sha=${HEAD}`]],
]) {
  test(`${label} is a usage error with exit 2 and no GitHub read`, async () => {
    const fake = createWaitWorld();

    const result = await run(argv, fake);

    assert.equal(result.status, 2);
    assert.match(result.stderr, /^usage: wait-required-checks\.mjs/);
    assert.deepEqual(fake.calls, []);
  });
}

test("a finished wait prints its result and exits 0", async () => {
  const fake = createWaitWorld({ checkRuns: passingChecks(), runs: [workflowRun(7, "completed")] });

  const result = await run(["--repo=o/r", `--head-sha=${HEAD}`], fake);

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.json.result, "finished");
  assert.equal(result.json.headSha, HEAD);
});

test("a stuck run exits 1 under the queue limit the caller passes", async () => {
  const fake = createWaitWorld({ runs: [workflowRun(7, "queued", { createdAt: START - 3 * MINUTE })] });

  const result = await run(["--repo=o/r", `--head-sha=${HEAD}`, "--queue-limit-minutes=2"], fake);

  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.json.result, "stuck_in_queue");
  assert.deepEqual(fake.pauses, []);
});

test("a failed GitHub read exits 2 with the endpoint and prints no result", async () => {
  const fake = createWaitWorld();
  const runner = (args) => {
    if (args.at(-1).includes("/actions/runs?")) {
      return { status: 1, stderr: "HTTP 502: Bad Gateway", stdout: "" };
    }
    return fake.runner(args);
  };

  const result = await run(["--repo=o/r", `--head-sha=${HEAD}`], { ...fake, runner });

  assert.equal(result.status, 2);
  assert.equal(result.json, null);
  assert.match(result.stderr, /workflow runs at repos\/o\/r\/actions\/runs\?head_sha=a{40}.*HTTP 502/);
});

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { TEMP_VARIABLES, tempEnvironment } from "./run-with-temp-root.mjs";

const RUNNER = fileURLToPath(new URL("./run-with-temp-root.mjs", import.meta.url));
const CHILD = fileURLToPath(new URL("./fixtures/temp-root-child.mjs", import.meta.url));
const LEAKING_TEST = fileURLToPath(new URL("./fixtures/temp-leak-test.mjs", import.meta.url));

// Each run gets a private base temp directory, so the runner's root is created
// there and the test can see that the root is gone afterwards.
function runRunner(t, args) {
  const base = mkdtempSync(join(tmpdir(), "temp-root-runner-"));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const env = tempEnvironment(base);
  // A node:test parent marks its children; the leaking test must run as a top-level run.
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, [RUNNER, ...args], { encoding: "utf8", env });
  return { ...run, base, remaining: readdirSync(base) };
}

function childView(stdout) {
  return JSON.parse(stdout.split("\n").find((line) => line.startsWith("{")));
}

test("the command sees TEMP, TMP and TMPDIR pointed at a fresh root that is removed afterwards", (t) => {
  const run = runRunner(t, ["node", CHILD, "clean"]);
  assert.equal(run.status, 0, run.stderr);
  const seen = childView(run.stdout);
  assert.equal(dirname(seen.tmpdir), run.base);
  for (const name of TEMP_VARIABLES) assert.equal(seen[name], seen.tmpdir);
  assert.deepEqual(run.remaining, []);
  assert.equal(run.stderr, "");
});

test("a deliberately leaking test fails the run, is listed, and the root is still removed", (t) => {
  const run = runRunner(t, ["node", "--test", LEAKING_TEST]);
  assert.equal(run.status, 1);
  assert.match(run.stdout, /# pass 1/);
  assert.match(run.stderr, /the tests left 1 entries in the temp root/);
  assert.match(run.stderr, /^ {2}deliberate-leak-\w+\/$/m);
  assert.deepEqual(run.remaining, []);
});

test("a grandchild that inherits the environment and leaks is caught", (t) => {
  const run = runRunner(t, ["node", CHILD, "grandchild-leak"]);
  assert.equal(run.status, 1);
  assert.match(run.stderr, /^ {2}grandchild-leak-\w+\/$/m);
  assert.deepEqual(run.remaining, []);
});

test("a failing command keeps its exit code and the root is removed", (t) => {
  const run = runRunner(t, ["node", "-e", "process.exit(3)"]);
  assert.equal(run.status, 3);
  assert.equal(run.stderr, "");
  assert.deepEqual(run.remaining, []);
});

test("a command that cannot start fails the run and the root is removed", (t) => {
  const run = runRunner(t, ["dod-guard-no-such-command"]);
  assert.equal(run.status, 1);
  assert.match(run.stderr, /could not start dod-guard-no-such-command/);
  assert.deepEqual(run.remaining, []);
});

test("no command is a usage error", (t) => {
  const run = runRunner(t, []);
  assert.equal(run.status, 2);
  assert.match(run.stderr, /^usage: /);
  assert.deepEqual(run.remaining, []);
});

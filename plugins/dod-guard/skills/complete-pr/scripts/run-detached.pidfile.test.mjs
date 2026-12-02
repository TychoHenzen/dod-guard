// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import fs from "node:fs";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import path from "node:path";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import process from "node:process";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { launch, launchAsync, SLEEP_SCRIPT, tempStateDir } from "./run-detached.test-support.mjs";

const RUNS = 30;
const GUARD_MS = 10_000;
const MISSING = "unreadable ENOENT";
// After start returns: the launcher's claim line, then the supervisor's line.
const CLAIM_AND_SUPERVISOR = /^\d+\n\d+\n$/;
// While start runs: at least the launcher's whole claim line.
const WHOLE_CLAIM = /^\d+\n/;
// A read is bad when the file exists and its text does not match `shape`.
function isBadRead(text, shape) {
  return text !== MISSING && !shape.test(text);
}

function readPid(pidFile) {
  try {
    return fs.readFileSync(pidFile, "utf8");
  } catch (error) {
    return `unreadable ${error.code}`;
  }
}

// Reads the pid file in a tight loop until exit-code exists. Skips reads before the file
// exists; returns every other read `shape` rejects, plus a marker when exit-code never appears.
function badPidReads(stateDir, shape) {
  const pidFile = path.join(stateDir, "pid");
  const exitFile = path.join(stateDir, "exit-code");
  const deadline = Date.now() + GUARD_MS;
  const bad = [];
  while (!fs.existsSync(exitFile) && Date.now() < deadline) {
    const text = readPid(pidFile);
    if (isBadRead(text, shape)) {
      bad.push(text);
    }
  }
  if (!fs.existsSync(exitFile)) {
    bad.push("no exit-code");
  }
  return bad;
}

test("never exposes an empty or partial pid file while the supervisor boots", () => {
  const bad = [];
  for (let run = 0; run < RUNS; run += 1) {
    const stateDir = tempStateDir();
    const started = launch(["start", stateDir, "--", "node", "-e", "0"]);
    assert.equal(started.status, 0, started.stdout);
    bad.push(...badPidReads(stateDir, CLAIM_AND_SUPERVISOR));
  }
  assert.equal(bad.length, 0, `${bad.length} bad pid reads, first: ${JSON.stringify(bad[0])}`);
});

test("never exposes a pid file without a whole claim line while start runs", async () => {
  const bad = [];
  for (let run = 0; run < RUNS; run += 1) {
    const stateDir = tempStateDir();
    const exited = launchAsync(["start", stateDir, "--", "node", "-e", "0"]);
    bad.push(...badPidReads(stateDir, WHOLE_CLAIM));
    // biome-ignore lint/performance/noAwaitInLoops: Each start must finish before the next one runs.
    assert.equal(await exited, 0);
  }
  assert.equal(bad.length, 0, `${bad.length} bad pid reads, first: ${JSON.stringify(bad[0])}`);
});

test("records the launcher pid, then a live supervisor pid, before start returns", () => {
  const stateDir = tempStateDir();
  const started = launch(["start", stateDir, "--", "node", "-e", SLEEP_SCRIPT]);
  assert.equal(started.status, 0, started.stdout);

  const [claim, supervisor] = fs.readFileSync(path.join(stateDir, "pid"), "utf8").split("\n");
  assert.equal(claim, String(started.pid));
  assert.doesNotThrow(() => process.kill(Number.parseInt(supervisor, 10), 0));
  assert.equal(launch(["wait", stateDir, "--seconds", "20"]).status, 0);
});

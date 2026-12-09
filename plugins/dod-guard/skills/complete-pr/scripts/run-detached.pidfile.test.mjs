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
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { setImmediate as tick } from "node:timers/promises";
import { launch, launchAsync, SLEEP_SCRIPT, tempStateDir } from "./run-detached.test-support.mjs";

const RUNS = 30;
// How long the supervisor gets to write exit-code once the launcher has exited. On 16 logical CPUs at
// 100% load, that took up to 27.9 s, nearly all of it the startup of the supervisor's Node process and of
// its child's. The supervisor's own log open, temp write and rename took under 0.5 s. So the window is
// about twice the worst measured.
const GUARD_MS = 60_000;
// A cap for a launcher that hangs, counted from the call.
const LAUNCH_GUARD_MS = 60_000;
const MISSING = "unreadable ENOENT";
const NO_EXIT_CODE = "no exit-code";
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

const STDERR_PREVIEW_CHARS = 300;

function readStderrPreview(stateDir) {
  try {
    return fs.readFileSync(path.join(stateDir, "stderr.log"), "utf8").slice(0, STDERR_PREVIEW_CHARS);
  } catch {
    return "";
  }
}

// The pid file's second line is the supervisor's pid; a missing file or a line that is not a pid reads as none.
function supervisorPid(stateDir) {
  const pid = Number.parseInt(readPid(path.join(stateDir, "pid")).split("\n")[1], 10);
  if (Number.isInteger(pid) && pid > 0) {
    return pid;
  }
  return null;
}

// EPERM means the process exists and belongs to someone else, so it is alive.
function liveness(pid) {
  try {
    process.kill(pid, 0);
    return "alive";
  } catch (error) {
    if (error.code === "EPERM") {
      return "alive";
    }
    return "dead";
  }
}

function presence(file) {
  if (fs.existsSync(file)) {
    return "present";
  }
  return "absent";
}

// Names what a run that never wrote exit-code left behind, so a failure shows which of the launcher,
// the rename or the supervisor stalled.
function describeStall(stateDir) {
  const tmp = presence(path.join(stateDir, "exit-code.tmp"));
  const stderr = JSON.stringify(readStderrPreview(stateDir));
  const pid = supervisorPid(stateDir);
  let supervisor = "none";
  if (pid !== null) {
    supervisor = `${pid} ${liveness(pid)}`;
  }
  return `exit-code.tmp ${tmp}; stderr.log ${stderr}; supervisor pid ${supervisor}`;
}

// Reads the pid file in a tight loop until exit-code exists. Skips reads before the file
// exists; returns every other read `shape` rejects, plus a marker when exit-code never appears.
// The supervisor only starts once the launcher has run, and a loaded machine can keep the launcher
// busy past GUARD_MS. So the guard window opens when `launcherExit` settles, and LAUNCH_GUARD_MS only
// caps a launcher that hangs.
async function badPidReads(stateDir, shape, launcherExit) {
  const pidFile = path.join(stateDir, "pid");
  const exitFile = path.join(stateDir, "exit-code");
  let deadline = Date.now() + LAUNCH_GUARD_MS;
  launcherExit.then(() => {
    deadline = Date.now() + GUARD_MS;
  });
  const bad = [];
  while (!fs.existsSync(exitFile) && Date.now() < deadline) {
    const text = readPid(pidFile);
    if (isBadRead(text, shape)) {
      bad.push(text);
    }
    // biome-ignore lint/performance/noAwaitInLoops: Each pass yields so the launcher's exit can reset the deadline.
    await tick();
  }
  if (!fs.existsSync(exitFile)) {
    bad.push(`${NO_EXIT_CODE}: ${describeStall(stateDir)}`);
  }
  return bad;
}

// A run that never wrote exit-code already fails the test. Stopping there keeps a broken supervisor from
// holding the tier for RUNS full windows, which is 30 minutes at GUARD_MS.
function stalled(reads) {
  return reads.at(-1)?.startsWith(NO_EXIT_CODE) === true;
}

test("never exposes an empty or partial pid file while the supervisor boots", async () => {
  const bad = [];
  for (let run = 0; run < RUNS; run += 1) {
    const stateDir = tempStateDir();
    const started = launch(["start", stateDir, "--", "node", "-e", "0"]);
    assert.equal(started.status, 0, started.stdout);
    // biome-ignore lint/performance/noAwaitInLoops: Each run must finish before the next one starts.
    const reads = await badPidReads(stateDir, CLAIM_AND_SUPERVISOR, Promise.resolve());
    bad.push(...reads);
    if (stalled(reads)) {
      break;
    }
  }
  assert.equal(bad.length, 0, `${bad.length} bad pid reads, first: ${JSON.stringify(bad[0])}`);
});

test("never exposes a pid file without a whole claim line while start runs", async () => {
  const bad = [];
  for (let run = 0; run < RUNS; run += 1) {
    const stateDir = tempStateDir();
    const exited = launchAsync(["start", stateDir, "--", "node", "-e", "0"]);
    // biome-ignore lint/performance/noAwaitInLoops: Each start must finish before the next one runs.
    const reads = await badPidReads(stateDir, WHOLE_CLAIM, exited);
    bad.push(...reads);
    assert.equal(await exited, 0);
    if (stalled(reads)) {
      break;
    }
  }
  assert.equal(bad.length, 0, `${bad.length} bad pid reads, first: ${JSON.stringify(bad[0])}`);
});

test("describes a stalled run by its temp file, stderr and supervisor pid", () => {
  const stateDir = tempStateDir();
  fs.mkdirSync(stateDir, { recursive: true });
  fs.writeFileSync(path.join(stateDir, "exit-code.tmp"), "0");
  fs.writeFileSync(path.join(stateDir, "stderr.log"), "boom");
  fs.writeFileSync(path.join(stateDir, "pid"), `1\n${process.pid}\n`);

  assert.equal(
    describeStall(stateDir),
    `exit-code.tmp present; stderr.log "boom"; supervisor pid ${process.pid} alive`,
  );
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

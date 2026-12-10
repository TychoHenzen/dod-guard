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
import { describeStall } from "./lib/testing/run-detached-pidfile.mjs";
import { launch, SLEEP_SCRIPT, tempStateDir } from "./run-detached.test-support.mjs";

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

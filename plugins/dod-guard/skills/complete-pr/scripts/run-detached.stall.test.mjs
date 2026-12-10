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
import { describeStall } from "./lib/testing/run-detached-stall.mjs";
import { tempStateDir } from "./run-detached.test-support.mjs";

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

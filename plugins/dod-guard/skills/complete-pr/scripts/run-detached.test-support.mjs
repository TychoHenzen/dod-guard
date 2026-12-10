import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { after } from "node:test";

const LAUNCHER = path.join(import.meta.dirname, "run-detached.mjs");
const stateRoots = [];

// Removes every state root once the importing test file finishes. Each test
// waits for its run to report an end first. The retries ride out a supervisor
// or child that is still closing its log files, which Windows will not delete
// while they are open.
after(() => {
  for (const root of stateRoots) {
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
const EXIT_ALREADY_RUNNING = 3;
const EXIT_STILL_RUNNING = 4;
const EXIT_SUPERVISOR_DIED = 5;
// biome-ignore lint/security/noSecrets: Inline Node script text for a test child, not a credential.
const SLEEP_SCRIPT = "setTimeout(()=>{},4000)";

function launch(args) {
  return spawnSync(process.execPath, [LAUNCHER, ...args], { encoding: "utf8" });
}

function launchAsync(args) {
  return new Promise((resolve) => {
    spawn(process.execPath, [LAUNCHER, ...args], { stdio: "ignore" }).on("close", resolve);
  });
}

function tempStateDir() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "run-detached-"));
  stateRoots.push(root);
  return path.join(root, "state");
}

export {
  EXIT_ALREADY_RUNNING,
  EXIT_STILL_RUNNING,
  EXIT_SUPERVISOR_DIED,
  launch,
  launchAsync,
  SLEEP_SCRIPT,
  tempStateDir,
};

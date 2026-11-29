#!/usr/bin/env node
// Runs a command with TEMP, TMP and TMPDIR pointed at a fresh temp root, then
// fails when the command left anything in it. `npm test` runs the whole suite
// through this script, so a test that does not remove its temp files fails the
// run instead of filling the developer's temp directory.
// Usage: node scripts/ci/run-with-temp-root.mjs <command> [args...]

import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { npmCommand } from "./npm-command.mjs";

// os.tmpdir() reads TEMP and TMP on Windows and TMPDIR elsewhere; Git,
// PowerShell and Chromium read the same names.
export const TEMP_VARIABLES = ["TEMP", "TMP", "TMPDIR"];
// Short, because Windows paths under the root still have to fit in MAX_PATH.
const ROOT_PREFIX = "dg-test-";
const LISTED = 40;
const USAGE = "usage: node scripts/ci/run-with-temp-root.mjs <command> [args...]\n";

// ASSUMPTION: every process the suite starts takes its temp location from
// these variables. A child spawned with an env that drops them writes outside
// the root and escapes this check, so test spawns must pass them through.
// npm and tsc turn on Node's compile cache, which lives in os.tmpdir() and is
// meant to outlive the run. In the root it would read as a leak and be thrown
// away each run, so the run turns the cache off.
export function tempEnvironment(root, env = process.env) {
  return {
    ...env,
    ...Object.fromEntries(TEMP_VARIABLES.map((name) => [name, root])),
    NODE_DISABLE_COMPILE_CACHE: "1",
  };
}

function commandFor([command, ...args]) {
  if (command === "npm") {
    return npmCommand(args);
  }
  if (command === "node") {
    return { command: process.execPath, args, shell: false };
  }
  return { command, args, shell: false };
}

function run({ command, args, shell }, env) {
  return new Promise((done) => {
    const child = spawn(command, args, { env, shell, stdio: "inherit" });
    // An interrupted run still reaches the leftover check and the cleanup.
    const forward = (signal) => child.kill(signal);
    process.on("SIGINT", forward);
    process.on("SIGTERM", forward);
    const finish = (result) => {
      process.off("SIGINT", forward);
      process.off("SIGTERM", forward);
      done(result);
    };
    child.on("error", (error) => finish({ code: 1, error }));
    child.on("exit", (code, signal) => finish({ code: code ?? 1, signal }));
  });
}

export function leftovers(root) {
  return readdirSync(root, { withFileTypes: true })
    .map((entry) => (entry.isDirectory() ? `${entry.name}/` : entry.name))
    .sort();
}

function leakReport(root, left) {
  if (left.length === 0) {
    return "";
  }
  const shown = left.slice(0, LISTED).map((name) => `  ${name}\n`);
  const more = left.length > LISTED ? [`  ...and ${left.length - LISTED} more\n`] : [];
  return [
    `run-with-temp-root: the tests left ${left.length} entries in the temp root ${root}.\n`,
    "Each test must remove the temp files and folders it creates, in a finally block or an after hook:\n",
    ...shown,
    ...more,
  ].join("");
}

function removeRoot(root) {
  try {
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    return undefined;
  } catch (error) {
    return error;
  }
}

function inspect(root) {
  try {
    return { left: leftovers(root) };
  } catch (error) {
    return { left: [], error };
  }
}

function problemsOf(root, { command, result, inspection, removal }) {
  return [
    result.error && `could not start ${command}: ${result.error.message}`,
    inspection.error && `could not read ${root}: ${inspection.error.message}`,
    removal && `could not remove ${root}: ${removal.message}`,
  ].filter(Boolean);
}

// The command's own failure wins; otherwise a leak, an unreadable root, or a
// root that could not be removed fails the run.
function verdict(root, outcome, stderr) {
  const problems = problemsOf(root, outcome);
  const { left } = outcome.inspection;
  const lines = problems.map((problem) => `run-with-temp-root: ${problem}\n`);
  stderr.write(lines.join("") + leakReport(root, left));
  if (outcome.result.code !== 0) {
    return outcome.result.code;
  }
  return Number(problems.length + left.length > 0);
}

export async function runWithTempRoot(argv, { stderr = process.stderr } = {}) {
  if (argv.length === 0) {
    stderr.write(USAGE);
    return 2;
  }
  const root = mkdtempSync(join(tmpdir(), ROOT_PREFIX));
  let result;
  let inspection;
  let removal;
  try {
    result = await run(commandFor(argv), tempEnvironment(root));
    inspection = inspect(root);
  } finally {
    removal = removeRoot(root);
  }
  return verdict(root, { command: argv[0], result, inspection, removal }, stderr);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await runWithTempRoot(process.argv.slice(2));
}

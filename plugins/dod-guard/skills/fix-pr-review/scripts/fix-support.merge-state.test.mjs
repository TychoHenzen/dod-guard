// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { spawnSync } from "node:child_process";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { tmpdir } from "node:os";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { join } from "node:path";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import process from "node:process";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { after, test } from "node:test";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("fix-support.mjs", import.meta.url));
const savedDirectories = [];

function savedPullRequest(pullRequest) {
  const directory = mkdtempSync(join(tmpdir(), "merge-state-"));
  savedDirectories.push(directory);
  const path = join(directory, "pull.json");
  writeFileSync(path, JSON.stringify(pullRequest));
  return path;
}

function runFixSupport(args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });
}

after(() => {
  for (const directory of savedDirectories) {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("merge-state prints the outcome for a saved pull request", () => {
  const run = runFixSupport([
    "merge-state",
    `--input=${savedPullRequest({ number: 7, mergeable: false, mergeable_state: "dirty" })}`,
  ]);
  assert.equal(run.status, 0);
  assert.deepEqual(JSON.parse(run.stdout), { mergeable: false, mergeableState: "dirty", outcome: "conflict" });
});

test("merge-state without --input prints the usage and exits 3", () => {
  const run = runFixSupport(["merge-state"]);
  assert.equal(run.status, 3);
  assert.match(run.stderr, /fix-support\.mjs merge-state --input=<pull\.json>/);
});

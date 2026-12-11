import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { after, test } from "node:test";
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

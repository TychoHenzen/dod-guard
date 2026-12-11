// CI scans a fresh checkout, so a local scan inside a git repository must
// leave out the scratch files git ignores, and a scan outside git must read
// every file as before.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { writeTree } from "./formatter-width-test-support.mjs";
import {
  IGNORE_REPORTS,
  TWELVE_LINE_FUNCTION,
} from "./git-ignored-test-support.mjs";
import { git } from "./quality-pr-gate-cli-test-support.mjs";

const SCANNER = fileURLToPath(
  new URL(
    "../../../../../skills/quality-refactor/scripts/quality-scan.mjs",
    import.meta.url,
  ),
);

// The scratch copy from the issue's report, in a folder .gitignore names.
const IGNORED_COPY = { "reports/copy.mjs": TWELVE_LINE_FUNCTION };

// src/a.mjs is committed when `inGit`; every file in `scratch` is written
// after the commit, so git sees it as untracked.
function project(t, { inGit, gitignore = IGNORE_REPORTS, scratch }) {
  const root = mkdtempSync(join(tmpdir(), "quality-scan-git-ignored-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeTree(root, {
    ".gitignore": gitignore,
    "src/a.mjs": TWELVE_LINE_FUNCTION,
  });
  if (inGit) {
    git(root, "init", "-q");
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "base");
  }
  writeTree(root, scratch);
  return root;
}

function scan(root, paths = ["."], flags = []) {
  const args = [SCANNER, ...paths, `--root=${root}`, "--format=json"];
  const result = spawnSync(process.execPath, [...args, ...flags], {
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

const scannedPaths = (result) => result.files.map((file) => file.path);

// One duplicate-block finding comes per repeated window, so a 12-line copy
// names each file several times.
function duplicateFiles(result) {
  const files = result.violations
    .filter((violation) => violation.rule === "duplicate-block")
    .map((violation) => violation.file);
  return [...new Set(files)].sort();
}

test("a scan of a git repository leaves out a git-ignored copy", (t) => {
  const result = scan(project(t, { inGit: true, scratch: IGNORED_COPY }));
  const named = result.violations.filter(
    (violation) => violation.file === "reports/copy.mjs",
  );
  assert.deepEqual(named, []);
  assert.deepEqual(duplicateFiles(result), []);
  assert.deepEqual(scannedPaths(result), ["src/a.mjs"]);
});

test("outside git a .gitignore changes nothing the scan finds", (t) => {
  const scratch = IGNORED_COPY;
  const ignoring = scan(project(t, { inGit: false, scratch }));
  const plain = scan(project(t, { inGit: false, gitignore: "", scratch }));
  assert.deepEqual(ignoring, plain);
  assert.deepEqual(scannedPaths(ignoring), ["reports/copy.mjs", "src/a.mjs"]);
  assert.deepEqual(duplicateFiles(ignoring), ["reports/copy.mjs", "src/a.mjs"]);
});

test("an untracked file git does not ignore is still scanned", (t) => {
  const scratch = { "src/b.mjs": TWELVE_LINE_FUNCTION };
  const result = scan(project(t, { inGit: true, scratch }));
  assert.deepEqual(duplicateFiles(result), ["src/a.mjs", "src/b.mjs"]);
});

test("--exclude and the built-in skipped folders still apply in git", (t) => {
  const scratch = {
    "samples/copy.mjs": TWELVE_LINE_FUNCTION,
    "node_modules/pkg/copy.mjs": TWELVE_LINE_FUNCTION,
    "dist/copy.mjs": TWELVE_LINE_FUNCTION,
  };
  const root = project(t, { inGit: true, scratch });
  const result = scan(root, ["."], ["--exclude=/samples/"]);
  assert.deepEqual(scannedPaths(result), ["src/a.mjs"]);
  assert.deepEqual(duplicateFiles(result), []);
});

test("an ignored folder or file named on the command line is scanned", (t) => {
  const root = project(t, { inGit: true, scratch: IGNORED_COPY });
  const folder = scan(root, ["reports", "src"]);
  assert.deepEqual(scannedPaths(folder), ["reports/copy.mjs", "src/a.mjs"]);
  assert.deepEqual(duplicateFiles(folder), ["reports/copy.mjs", "src/a.mjs"]);
  const file = scan(root, ["reports/copy.mjs"]);
  assert.deepEqual(scannedPaths(file), ["reports/copy.mjs"]);
});

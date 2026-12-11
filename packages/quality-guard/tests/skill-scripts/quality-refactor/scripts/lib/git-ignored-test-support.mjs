// Builds the issue's case: a tracked function and a scratch copy of it that
// git ignores. The repository is real, because only git can say what it
// ignores.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { writeTree } from "./formatter-width-test-support.mjs";
import { git } from "./quality-pr-gate-cli-test-support.mjs";

// Every six-line window of this 12-line function is distinct and holds no
// bare brace, so an exact copy of it in a second file is a duplicate-block
// finding.
export const TWELVE_LINE_FUNCTION = `export function total(items) {
  const first = items[0] ?? 0;
  const second = items[1] ?? 0;
  const third = items[2] ?? 0;
  const fourth = items[3] ?? 0;
  const sum = first + second + third + fourth;
  const scaled = sum * items.length;
  const offset = scaled - first;
  const ratio = offset / (second || 1);
  const rounded = Math.round(ratio);
  return rounded + third + fourth;
}
`;

export const IGNORE_REPORTS = "reports/\n";

export const IGNORED_COPY = { "reports/copy.mjs": TWELVE_LINE_FUNCTION };

const SCANNER = fileURLToPath(
  new URL(
    "../../../../../skills/quality-refactor/scripts/quality-scan.mjs",
    import.meta.url,
  ),
);

// `tracked` is committed when `inGit`; every file in `scratch` is written
// after the commit, so git sees it as untracked.
export function project(t, { inGit, tracked, scratch }) {
  const root = mkdtempSync(join(tmpdir(), "quality-scan-git-ignored-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeTree(root, tracked);
  if (inGit) {
    git(root, "init", "-q");
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "base");
  }
  writeTree(root, scratch);
  return root;
}

export function scanJson(root, paths = ["."], flags = []) {
  const args = [SCANNER, ...paths, `--root=${root}`, "--format=json"];
  const result = spawnSync(process.execPath, [...args, ...flags], {
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

export const scannedPaths = (result) => result.files.map((file) => file.path);

// One duplicate-block finding comes per repeated window, so a 12-line copy
// names each file several times.
export function duplicateFiles(result) {
  const files = result.violations
    .filter((violation) => violation.rule === "duplicate-block")
    .map((violation) => violation.file);
  return [...new Set(files)].sort();
}

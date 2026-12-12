// A scan of a plain checkout reads its own settings. --settings-root moves the
// whole read of .quality-guard.json and the line-width configs to another
// folder, which is how the gate and review-pr judge a pull request by its
// merge base.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { lineOf, writeTree } from "./formatter-width-test-support.mjs";

const SCANNER = fileURLToPath(
  new URL(
    "../../../../../skills/quality-refactor/scripts/quality-scan.mjs",
    import.meta.url,
  ),
);
const WIDTH_120 = "root = true\n\n[*]\nmax_line_length = 120\n";
const WIDTH_400 = "root = true\n\n[*]\nmax_line_length = 400\n";
const SOURCES = {
  "src/app.mjs": `${lineOf(200)}\n`,
  "src/hidden/big.mjs": `${lineOf(200)}\n`,
};

function folder(t, files) {
  const root = mkdtempSync(join(tmpdir(), "quality-scan-settings-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeTree(root, files);
  return root;
}

function lineLengthFiles(root, ...flags) {
  const result = spawnSync(
    process.execPath,
    [SCANNER, ".", `--root=${root}`, "--format=json", ...flags],
    { encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout)
    .violations.filter((violation) => violation.rule === "line-length")
    .map((violation) => violation.file)
    .sort();
}

test("a scan with no settings root uses the scanned folder's own settings", (t) => {
  const root = folder(t, {
    ...SOURCES,
    ".editorconfig": WIDTH_400,
    ".quality-guard.json": '{"excludePaths":["/src/"]}',
  });
  assert.deepEqual(lineLengthFiles(root), []);
});

test("a settings root replaces the scanned folder's width and excludePaths", (t) => {
  const own = folder(t, {
    ...SOURCES,
    ".editorconfig": WIDTH_400,
    ".quality-guard.json": '{"excludePaths":["/src/"]}',
  });
  const settings = folder(t, {
    ".editorconfig": WIDTH_120,
    ".quality-guard.json": '{"excludePaths":["/src/hidden/"]}',
  });
  assert.deepEqual(lineLengthFiles(own, `--settings-root=${settings}`), [
    "src/app.mjs",
  ]);
});

test("a settings root with no config files leaves the scan at the default width", (t) => {
  const own = folder(t, { ...SOURCES, ".editorconfig": WIDTH_400 });
  const settings = folder(t, { "README.md": "none\n" });
  assert.deepEqual(lineLengthFiles(own, `--settings-root=${settings}`), [
    "src/app.mjs",
    "src/hidden/big.mjs",
  ]);
});

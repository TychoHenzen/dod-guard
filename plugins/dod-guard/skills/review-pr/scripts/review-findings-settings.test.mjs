import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import process from "node:process";
import test from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("review-findings.mjs", import.meta.url));
// The repository's own quality-guard stands in for the installed plugin.
const QUALITY_GUARD = fileURLToPath(new URL("../../../../../packages/quality-guard", import.meta.url));
const FILLER_COLUMNS = 180;
const BASE_WIDTH = 120;
const RAISED_WIDTH = 400;
const LONG_LINE = `export const long = "${"a".repeat(FILLER_COLUMNS)}";\n`;
const SHORT_LINE = "export const short = 1;\n";
const EDITORCONFIG = ".editorconfig";
const QUALITY_GUARD_JSON = ".quality-guard.json";
const editorconfigAt = (width) => `root = true\n\n[*]\nmax_line_length = ${width}\n`;
const WIDTH_BASE = editorconfigAt(BASE_WIDTH);
const WIDTH_RAISED = editorconfigAt(RAISED_WIDTH);
const AT_BASE_WIDTH = /\(width 120\)/;

// Helpers throw rather than assert, so every assertion sits in a test.
function succeeded(result, what) {
  if (result.status !== 0) {
    throw new Error(`${what} failed (${result.status}): ${result.stderr}`);
  }
  return result.stdout;
}

function git(cwd, args) {
  const result = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, encoding: "utf8" });
  return succeeded(result, `git ${args[0]}`).trim();
}

function commit(repo, files, message) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  }
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "--quiet", "-m", message]);
  return git(repo, ["rev-parse", "HEAD"]);
}

// `base` is the merge base's tree and `head` the pull request's own change on
// top of it. Returns the scan's lines for line-length findings, as
// `file:existing`, where `existing` marks one the merge base already had.
function lineLengthFindings(dir, { base, head }) {
  const repo = join(dir, "repo");
  mkdirSync(repo);
  git(repo, ["init", "--quiet"]);
  const mergeBase = commit(repo, base, "base");
  commit(repo, head, "head");
  const registry = join(dir, "plugins.json");
  writeFileSync(registry, JSON.stringify([{ id: "quality-guard@local", enabled: true, installPath: QUALITY_GUARD }]));
  const out = join(dir, "scan.json");
  const args = ["scan", "--client=claude", `--registry=${registry}`, `--root=${repo}`, `--out=${out}`];
  const run = spawnSync(process.execPath, [SCRIPT, ...args, `--base=${mergeBase}`], { encoding: "utf8" });
  succeeded(run, "scan");
  return JSON.parse(readFileSync(out, "utf8"))
    .violations.filter((item) => item.rule === "line-length")
    .map((item) => ({ file: item.file, existing: item.existing === true, message: item.message }));
}

function inTempDir(body) {
  const dir = mkdtempSync(join(tmpdir(), "review-settings-"));
  try {
    body(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("a pull request that excludes a path in .quality-guard.json still has its findings there reviewed", () => {
  inTempDir((dir) => {
    const found = lineLengthFindings(dir, {
      base: { [QUALITY_GUARD_JSON]: "{}\n", "src/app.mjs": SHORT_LINE },
      head: { [QUALITY_GUARD_JSON]: '{"excludePaths":["src/hidden/"]}\n', "src/hidden/big.mjs": LONG_LINE },
    });
    assert.deepEqual(
      found.map(({ file, existing }) => ({ file, existing })),
      [{ file: "src/hidden/big.mjs", existing: false }],
    );
  });
});

test("a pull request that raises max_line_length still has a new long line judged at the merge base's width", () => {
  inTempDir((dir) => {
    const found = lineLengthFindings(dir, {
      base: { [EDITORCONFIG]: WIDTH_BASE, "src/app.mjs": SHORT_LINE },
      head: { [EDITORCONFIG]: WIDTH_RAISED, "src/app.mjs": `${SHORT_LINE}${LONG_LINE}` },
    });
    assert.equal(found.length, 1);
    assert.equal(found[0].file, "src/app.mjs");
    assert.equal(found[0].existing, false);
    assert.match(found[0].message, AT_BASE_WIDTH);
  });
});

test("a long line the merge base already had stays marked existing after the pull request raises the width", () => {
  inTempDir((dir) => {
    const found = lineLengthFindings(dir, {
      base: { [EDITORCONFIG]: WIDTH_BASE, "src/old.mjs": `${LONG_LINE}${SHORT_LINE}` },
      head: { [EDITORCONFIG]: WIDTH_RAISED, "src/old.mjs": `${LONG_LINE}export const other = 2;\n` },
    });
    assert.equal(found.length, 1);
    assert.equal(found[0].existing, true);
  });
});

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { readRepositoryFiles } from "./repository-files.mjs";

const SCRIPT = fileURLToPath(new URL("./open-issue-owners.mjs", import.meta.url));
const LISTING_FAILED = /git ls-files failed/u;
const SPAWN_FAILED = /spawn git ENOENT/u;
const GIT_FAILED = 128;

test("the file listing holds tracked and untracked files, and leaves out ignored ones", () => {
  const root = mkdtempSync(join(tmpdir(), "open-issue-files-"));
  try {
    const git = (...args) => spawnSync("git", ["-C", root, ...args], { encoding: "utf8" });
    assert.equal(git("init", "--quiet").status, 0);
    mkdirSync(join(root, "docs"));
    writeFileSync(join(root, ".gitignore"), "ignored.txt\n");
    writeFileSync(join(root, "docs", "tracked file.md"), "x");
    writeFileSync(join(root, "ignored.txt"), "x");
    assert.equal(git("add", "docs").status, 0);
    writeFileSync(join(root, "untracked.mjs"), "x");
    assert.deepEqual(readRepositoryFiles(root).sort(), [".gitignore", "docs/tracked file.md", "untracked.mjs"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a failed file listing throws the git error", () => {
  const run = () => ({ status: GIT_FAILED, stdout: "", stderr: "fatal: not a git repository" });
  assert.throws(() => readRepositoryFiles("x", run), LISTING_FAILED);
  const missing = () => ({ error: new Error("spawn git ENOENT"), stdout: "", stderr: "" });
  assert.throws(() => readRepositoryFiles("x", missing), SPAWN_FAILED);
});

test("the CLI exits 2 before any GitHub read when the folder it runs in is not a checkout", () => {
  const dir = mkdtempSync(join(tmpdir(), "open-issue-owners-"));
  try {
    const terms = join(dir, "terms.txt");
    writeFileSync(terms, "plugins/a/b.mjs\n");
    const env = { ...process.env, GIT_CEILING_DIRECTORIES: dirname(dir) };
    const flags = ["--repository=o/r", "--issue=1", `--terms-file=${terms}`];
    const result = spawnSync(process.execPath, [SCRIPT, ...flags], { cwd: dir, env, encoding: "utf8" });
    assert.equal(result.status, 2);
    assert.match(result.stderr, LISTING_FAILED);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

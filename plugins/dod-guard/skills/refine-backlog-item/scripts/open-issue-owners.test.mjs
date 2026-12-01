import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { readOpenIssues, scopeOwners, searchNeedle } from "./open-issue-owners.mjs";

const SCRIPT = fileURLToPath(new URL("./open-issue-owners.mjs", import.meta.url));
const RIG = "Tests/Scenes/ShopNavigationRig.cs";
const BAKE = "WaitForBakeSync";
const FLAGS = ["--repository=o/r", "--issue=435"];
const GH_REFUSED = /HTTP 403/u;
const REPOSITORY_PROBLEM = /--repository must be owner\/name/u;
const FILE_MISSING = /ENOENT/u;
const NO_TERM = /--terms-file names no term/u;

const issue = (number, title, body) => ({ number, title, body, html_url: `https://github.com/o/r/issues/${number}` });
const runScript = (args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });

test("an issue citing the file by its last two parts with backslashes is an owner", () => {
  const issues = [issue(419, "Shop rig", "Fix scenes\\shopnavigationrig.cs:42."), issue(500, "Other", "Nothing")];
  assert.deepEqual(scopeOwners({ issues, terms: [RIG], issue: 435 }), [
    { number: 419, title: "Shop rig", url: "https://github.com/o/r/issues/419", terms: [RIG] },
  ]);
});

test("owners sort by matched term count, and a title match counts", () => {
  const issues = [issue(12, "WaitForBakeSync times out", null), issue(30, "Both", `See ${RIG} and ${BAKE}.`)];
  const owners = scopeOwners({ issues, terms: [RIG, BAKE], issue: 435 });
  assert.deepEqual(
    owners.map(({ number }) => number),
    [30, 12],
  );
  assert.deepEqual(owners[0].terms, [RIG, BAKE]);
  assert.deepEqual(owners[1].terms, [BAKE]);
});

test("the issue being refined is never its own owner", () => {
  assert.deepEqual(scopeOwners({ issues: [issue(435, "Self", RIG)], terms: [RIG], issue: 435 }), []);
});

test("the open issue read pages the REST list and drops pull requests", () => {
  const calls = [];
  const pages = [[issue(1, "a", ""), { ...issue(2, "b", ""), pull_request: {} }], [issue(3, "c", "")]];
  const run = (args) => {
    calls.push(args);
    return { status: 0, stdout: JSON.stringify(pages), stderr: "" };
  };
  assert.deepEqual(
    readOpenIssues("o/r", run).map(({ number }) => number),
    [1, 3],
  );
  assert.deepEqual(calls[0], ["api", "--paginate", "--slurp", "repos/o/r/issues?state=open&per_page=100"]);
});

test("a refused open issue read throws the GitHub error", () => {
  const run = () => ({ status: 1, stdout: "", stderr: "HTTP 403" });
  assert.throws(() => readOpenIssues("o/r", run), GH_REFUSED);
});

test("a needle is the lowercased last two path parts, or the trimmed symbol", () => {
  assert.equal(searchNeedle("C:\\repo\\Tests\\Scenes\\ShopNavigationRig.cs"), "scenes/shopnavigationrig.cs");
  assert.equal(searchNeedle(" WaitForBakeSync "), "waitforbakesync");
});

test("the CLI exits 2 before any GitHub read on bad flags, a missing terms file or no term", () => {
  const bare = runScript([]);
  assert.equal(bare.status, 2);
  assert.match(bare.stderr, REPOSITORY_PROBLEM);

  const dir = mkdtempSync(join(tmpdir(), "open-issue-owners-"));
  try {
    const missing = runScript([...FLAGS, `--terms-file=${join(dir, "absent.txt")}`]);
    assert.equal(missing.status, 2);
    assert.match(missing.stderr, FILE_MISSING);

    const blank = join(dir, "blank.txt");
    writeFileSync(blank, "\n  \n");
    const empty = runScript([...FLAGS, `--terms-file=${blank}`]);
    assert.equal(empty.status, 2);
    assert.match(empty.stderr, NO_TERM);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

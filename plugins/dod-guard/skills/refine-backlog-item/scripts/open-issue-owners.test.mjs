import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { readOpenIssues, readRepositoryFiles, scopeOwners, searchNeedle } from "./open-issue-owners.mjs";

const SCRIPT = fileURLToPath(new URL("./open-issue-owners.mjs", import.meta.url));
const RIG = "Tests/Scenes/ShopNavigationRig.cs";
const BAKE = "WaitForBakeSync";
const FLAGS = ["--repository=o/r", "--issue=435"];
const GH_REFUSED = /HTTP 403/u;
const REPOSITORY_PROBLEM = /--repository must be owner\/name/u;
const FILE_MISSING = /ENOENT/u;
const NO_TERM = /--terms-file names no term/u;
const LISTING_FAILED = /git ls-files failed/u;
const HANDOFF = "skills/next-ticket/scripts/handoff-evidence-problems.mjs";
const HANDOFF_FILE = `plugins/dod-guard/${HANDOFF}`;
const FOSSIL_INDEX = "packages/fossil/src/index.ts";
const INDEX_FILES = [
  "packages/fossil/src/index.ts",
  "packages/code-explorer/src/index.ts",
  "packages/knowledge-base/src/index.ts",
];

const OWNER = 7; // the number of the one open issue each new test lists
const REFINED = 1473; // the issue being refined, which is never its own owner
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

const ownerNumbers = (issues, terms, files) =>
  scopeOwners({ issues, terms, issue: REFINED, files }).map(({ number }) => number);

test("E1: an issue that cites only a file name no other file has is an owner", () => {
  const issues = [issue(OWNER, "Split the problems file", "Split handoff-evidence-problems.mjs:95-98 in two.")];
  assert.deepEqual(scopeOwners({ issues, terms: [HANDOFF], issue: REFINED, files: [HANDOFF_FILE, ...INDEX_FILES] }), [
    {
      number: OWNER,
      title: "Split the problems file",
      url: `https://github.com/o/r/issues/${OWNER}`,
      terms: [HANDOFF],
    },
  ]);
});

test("an issue that cites a planned file by name alone is an owner while no file has that name yet", () => {
  const issues = [issue(OWNER, "New helper", "Add `brand-new-helper.mjs` beside the others.")];
  assert.deepEqual(ownerNumbers(issues, ["plugins/dod-guard/lib/brand-new-helper.mjs"], INDEX_FILES), [OWNER]);
});

test("Keeps: an issue that says only a common file name is not an owner of an unrelated path", () => {
  const issues = [issue(OWNER, "Fix index", "The bug is in index.ts, and also in src/other.ts.")];
  assert.deepEqual(ownerNumbers(issues, [FOSSIL_INDEX], INDEX_FILES), []);
});

test("an issue that cites a common file name with its last folder still matches as it did", () => {
  const issues = [issue(OWNER, "Fix fossil", "The bug is in src/index.ts.")];
  assert.deepEqual(ownerNumbers(issues, [FOSSIL_INDEX], INDEX_FILES), [OWNER]);
});

test("a planned new file whose name another file already has is not searched by name alone", () => {
  const issues = [issue(OWNER, "Fix", "See handoff-evidence-problems.mjs.")];
  const files = ["plugins/dod-guard/lib/handoff-evidence-problems.mjs"];
  assert.deepEqual(ownerNumbers(issues, [HANDOFF], files), []);
});

test("a file name matches whole, in any case, with or without a line number", () => {
  const files = [HANDOFF_FILE];
  const cites = (text) => ownerNumbers([issue(OWNER, "Fix", text)], [HANDOFF], files);
  assert.deepEqual(cites("Edit Handoff-Evidence-Problems.MJS:95"), [OWNER]);
  assert.deepEqual(cites("(handoff-evidence-problems.mjs)."), [OWNER]);
  assert.deepEqual(cites("Edit old-handoff-evidence-problems.mjs"), []);
  assert.deepEqual(cites("Edit handoff-evidence-problems.mjs.bak"), []);
  assert.deepEqual(cites("Edit handoff-evidence-problems.mjsx"), []);
});

test("a file name written with another folder in front is a different file", () => {
  const issues = [issue(OWNER, "Fix", "Edit lib/handoff-evidence-problems.mjs and a\\handoff-evidence-problems.mjs")];
  assert.deepEqual(ownerNumbers(issues, [HANDOFF], [HANDOFF_FILE]), []);
});

test("Keeps: a planned path with backslashes finds an issue that cites the file name alone", () => {
  const issues = [issue(OWNER, "Split", "Split handoff-evidence-problems.mjs")];
  const planned = HANDOFF.replaceAll("/", "\\");
  assert.deepEqual(ownerNumbers(issues, [planned], [HANDOFF_FILE]), [OWNER]);
});

test("Keeps: a symbol term matches as before, and a folder or extensionless name is not searched alone", () => {
  const issues = [issue(OWNER, "WaitForBakeSync hangs", "Also the lib folder, a Makefile and release.mjs.")];
  const files = [HANDOFF_FILE];
  assert.deepEqual(ownerNumbers(issues, [BAKE], files), [OWNER]);
  assert.deepEqual(ownerNumbers(issues, ["src/lib", "build/Makefile", "tools/lib/"], files), []);
  assert.deepEqual(ownerNumbers(issues, ["tools/release.mjs"], files), [OWNER]);
});

test("without a file listing no file name is searched alone", () => {
  const issues = [issue(OWNER, "Split", "Split handoff-evidence-problems.mjs")];
  assert.deepEqual(ownerNumbers(issues, [HANDOFF], null), []);
});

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

test("a failed file listing throws the git error, and the CLI exits 2 before any GitHub read", () => {
  const run = () => ({ status: 128, stdout: "", stderr: "fatal: not a git repository" });
  assert.throws(() => readRepositoryFiles("x", run), LISTING_FAILED);

  const dir = mkdtempSync(join(tmpdir(), "open-issue-owners-"));
  try {
    const terms = join(dir, "terms.txt");
    writeFileSync(terms, "plugins/a/b.mjs\n");
    const env = { ...process.env, GIT_CEILING_DIRECTORIES: dirname(dir) };
    const result = spawnSync(process.execPath, [SCRIPT, ...FLAGS, `--terms-file=${terms}`], {
      cwd: dir,
      env,
      encoding: "utf8",
    });
    assert.equal(result.status, 2);
    assert.match(result.stderr, LISTING_FAILED);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { searchOwners } from "./open-issue-owners.mjs";

const OWNER = 7; // the number of the open issue that cites a file name
const OTHER = 8; // an open issue that names no planned file
const REFINED = 1473; // the issue being refined, which is never its own owner
const HANDOFF = "skills/next-ticket/scripts/handoff-evidence-problems.mjs";
const HANDOFF_FILE = `plugins/dod-guard/${HANDOFF}`;
const FOSSIL_INDEX = "packages/fossil/src/index.ts";
const INDEX_FILES = [FOSSIL_INDEX, "packages/code-explorer/src/index.ts", "packages/knowledge-base/src/index.ts"];
const LISTING_FAILED = /git ls-files failed/u;

const issue = (number, title, body) => ({ number, title, body });
const ISSUES = [
  issue(OWNER, "Split the problems file", "Split handoff-evidence-problems.mjs:95-98 in two. Also index.ts."),
  issue(OTHER, "Unrelated", "Nothing planned here."),
];

// Runs the command body on one planned term, with the checkout's files and the open issues injected.
function runCommand(term, files, issues = ISSUES) {
  const dir = mkdtempSync(join(tmpdir(), "open-issue-owners-command-"));
  try {
    const termsFile = join(dir, "terms.txt");
    writeFileSync(termsFile, `${term}\n`);
    const calls = [];
    const readers = {
      readFiles: () => files,
      readIssues: (repository) => {
        calls.push(repository);
        return issues;
      },
    };
    const result = searchOwners({ repository: "o/r", issue: REFINED, termsFile }, readers);
    return { ...result, report: JSON.parse(result.output), calls };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("E1: the command lists an issue that names a planned file only by a unique file name, and exits 1", () => {
  const { report, exitCode, calls } = runCommand(HANDOFF, [HANDOFF_FILE, ...INDEX_FILES]);
  assert.equal(exitCode, 1);
  assert.deepEqual(calls, ["o/r"]);
  assert.equal(report.searched, ISSUES.length);
  assert.deepEqual(report.terms, [HANDOFF]);
  assert.deepEqual(
    report.owners.map(({ number, terms }) => ({ number, terms })),
    [{ number: OWNER, terms: [HANDOFF] }],
  );
});

test("Keeps: the command lists nothing and exits 0 when the issue names only a common file name", () => {
  const { report, exitCode } = runCommand(FOSSIL_INDEX, INDEX_FILES);
  assert.equal(exitCode, 0);
  assert.deepEqual(report.owners, []);
});

test("a failed file listing stops the command before any issue is read", () => {
  const dir = mkdtempSync(join(tmpdir(), "open-issue-owners-command-"));
  try {
    const termsFile = join(dir, "terms.txt");
    writeFileSync(termsFile, `${HANDOFF}\n`);
    const readers = {
      readFiles: () => {
        throw new Error("git ls-files failed in x: fatal");
      },
      readIssues: () => assert.fail("the open issues were read after the listing failed"),
    };
    assert.throws(() => searchOwners({ repository: "o/r", issue: REFINED, termsFile }, readers), LISTING_FAILED);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// CI scans a fresh checkout, so a local scan inside a git repository must
// leave out the scratch files git ignores, and a scan outside git must read
// every file as before.

import assert from "node:assert/strict";
import test from "node:test";
import {
  duplicateFiles,
  IGNORE_REPORTS,
  IGNORED_COPY,
  project,
  scanJson,
  scannedPaths,
  TWELVE_LINE_FUNCTION,
} from "./git-ignored-test-support.mjs";

function repository(t, { inGit, gitignore = IGNORE_REPORTS, scratch }) {
  const tracked = {
    ".gitignore": gitignore,
    "src/a.mjs": TWELVE_LINE_FUNCTION,
  };
  return project(t, { inGit, tracked, scratch });
}

test("a scan of a git repository leaves out a git-ignored copy", (t) => {
  const result = scanJson(
    repository(t, { inGit: true, scratch: IGNORED_COPY }),
  );
  const named = result.violations.filter(
    (violation) => violation.file === "reports/copy.mjs",
  );
  assert.deepEqual(named, []);
  assert.deepEqual(duplicateFiles(result), []);
  assert.deepEqual(scannedPaths(result), ["src/a.mjs"]);
});

test("outside git a .gitignore changes nothing the scan finds", (t) => {
  const scratch = IGNORED_COPY;
  const ignoring = scanJson(repository(t, { inGit: false, scratch }));
  const plain = scanJson(
    repository(t, { inGit: false, gitignore: "", scratch }),
  );
  assert.deepEqual(ignoring, plain);
  assert.deepEqual(scannedPaths(ignoring), ["reports/copy.mjs", "src/a.mjs"]);
  assert.deepEqual(duplicateFiles(ignoring), ["reports/copy.mjs", "src/a.mjs"]);
});

test("an untracked file git does not ignore is still scanned", (t) => {
  const scratch = { "src/b.mjs": TWELVE_LINE_FUNCTION };
  const result = scanJson(repository(t, { inGit: true, scratch }));
  assert.deepEqual(duplicateFiles(result), ["src/a.mjs", "src/b.mjs"]);
});

test("--exclude and the built-in skipped folders still apply in git", (t) => {
  const scratch = {
    "samples/copy.mjs": TWELVE_LINE_FUNCTION,
    "node_modules/pkg/copy.mjs": TWELVE_LINE_FUNCTION,
    "dist/copy.mjs": TWELVE_LINE_FUNCTION,
  };
  const root = repository(t, { inGit: true, scratch });
  const result = scanJson(root, ["."], ["--exclude=/samples/"]);
  assert.deepEqual(scannedPaths(result), ["src/a.mjs"]);
  assert.deepEqual(duplicateFiles(result), []);
});

test("an ignored folder or file named on the command line is scanned", (t) => {
  const root = repository(t, { inGit: true, scratch: IGNORED_COPY });
  const folder = scanJson(root, ["reports", "src"]);
  assert.deepEqual(scannedPaths(folder), ["reports/copy.mjs", "src/a.mjs"]);
  assert.deepEqual(duplicateFiles(folder), ["reports/copy.mjs", "src/a.mjs"]);
  const file = scanJson(root, ["reports/copy.mjs"]);
  assert.deepEqual(scannedPaths(file), ["reports/copy.mjs"]);
});

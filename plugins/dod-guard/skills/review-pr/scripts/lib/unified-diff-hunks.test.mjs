// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { parseChangedLines, parseDiffLines } from "./unified-diff.mjs";

test("treats added lines that start with ++ as content, not as a header", () => {
  const diff = [
    "diff --git a/x.js b/x.js",
    "--- a/x.js",
    "+++ b/x.js",
    "@@ -1,0 +2,4 @@",
    "+a",
    "+++i;",
    "+++ b",
    "+c",
    "@@ -9,2 +11,1 @@",
    "----x",
    "-y",
    "+z",
  ].join("\n");

  const changed = parseChangedLines(diff);
  assert.deepEqual([...changed.keys()], ["x.js"]);
  assert.deepEqual([...changed.get("x.js")], [2, 3, 4, 5, 11]);
});

test("numbers removed lines from the hunk's original start and skips context lines", () => {
  const diff = ["--- a/x.js", "+++ b/x.js", "@@ -3,2 +3,0 @@", "-a", "-b", "@@ -9,3 +7,1 @@", "-c", " d", "-e"].join(
    "\n",
  );

  assert.deepEqual([...parseDiffLines(diff).removed.get("x.js")], [3, 4, 9, 11]);
});

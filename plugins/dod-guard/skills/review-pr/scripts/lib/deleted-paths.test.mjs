// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { parseDiffLines } from "./unified-diff.mjs";

// A binary or empty file has no `---` line, so only the header names its path.
test("lists each deleted path from its header, spaced and quoted ones included", () => {
  const diff = [
    "diff --git a/notes/empty file.txt b/notes/empty file.txt",
    "deleted file mode 100644",
    "index e69de29..0000000",
    'diff --git "a/art/\\303\\274.png" "b/art/\\303\\274.png"',
    "deleted file mode 100644",
    'Binary files "a/art/\\303\\274.png" and /dev/null differ',
    "diff --git a/gone.md b/gone.md",
    "deleted file mode 100644",
    "--- a/gone.md",
    "+++ /dev/null",
    "@@ -1 +0,0 @@",
    "-deleted file mode 100644",
  ].join("\n");

  assert.deepEqual(parseDiffLines(diff).deleted, ["notes/empty file.txt", "art/\u00fc.png", "gone.md"]);
});

// Git shows a symlink that became a regular file as a deletion and a creation.
test("a path deleted and created again in one diff is changed, not deleted", () => {
  const diff = [
    "diff --git a/link b/link",
    "deleted file mode 120000",
    "--- a/link",
    "+++ /dev/null",
    "@@ -1 +0,0 @@",
    "-target",
    "diff --git a/link b/link",
    "new file mode 100644",
    "--- /dev/null",
    "+++ b/link",
    "@@ -0,0 +1 @@",
    "+content",
  ].join("\n");
  const { added, deleted } = parseDiffLines(diff);

  assert.deepEqual(deleted, []);
  assert.deepEqual([...added.get("link")], [1]);
});

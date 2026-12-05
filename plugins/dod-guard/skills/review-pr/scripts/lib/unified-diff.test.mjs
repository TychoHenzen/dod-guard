// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { parseChangedLines, parseDiffLines } from "./unified-diff.mjs";

// Captured from `git diff --unified=0` with Git's default core.quotePath=true.
const SPECIAL_PATH_DIFF = [
  'diff --git "a/docs x/p & \\303\\274.md" "b/docs x/p & \\303\\274.md"',
  "index 7898192..6178079 100644",
  '--- "a/docs x/p & \\303\\274.md"\t',
  '+++ "b/docs x/p & \\303\\274.md"\t',
  "@@ -1 +1 @@",
  "-a",
  "+b",
  "diff --git a/gone.md b/gone.md",
  "deleted file mode 100644",
  "--- a/gone.md",
  "+++ /dev/null",
  "@@ -1 +0,0 @@",
  "-a",
  "diff --git a/sp ace.md b/sp ace.md",
  "--- a/sp ace.md\t",
  "+++ b/sp ace.md\t",
  "@@ -2,0 +3 @@",
  "+c",
  "diff --git a/img x.png b/img x.png",
  "Binary files a/img x.png and b/img x.png differ",
  "diff --git a/longname.md b/x.md",
  "similarity index 100%",
  "rename from longname.md",
  "rename to x.md",
  'diff --git "a/\\303\\274 old.md" "b/\\303\\274 new.md"',
  "similarity index 100%",
  'rename from "\\303\\274 old.md"',
  'rename to "\\303\\274 new.md"',
].join("\n");

test("decodes Git's quoted and TAB-terminated diff paths", () => {
  const sides = [
    '+++ "b/docs x/p & \\303\\274.md"\t',
    '+++ "b/quote\\"d\\\\back.md"',
    "+++ b/sp ace.md\t",
    "+++ /dev/null",
  ];
  const diff = sides.flatMap((side) => [side, "@@ -0,0 +1 @@", "+x"]).join("\n");
  assert.deepEqual([...parseChangedLines(diff).keys()], ["docs x/p & \u00fc.md", 'quote"d\\back.md', "sp ace.md"]);
});

test("records final-state lines for special-character paths", () => {
  const changed = parseChangedLines(SPECIAL_PATH_DIFF);

  assert.deepEqual([...changed.get("docs x/p & \u00fc.md")], [1]);
  assert.deepEqual([...changed.get("sp ace.md")], [3]);
  assert.equal(changed.has("gone.md"), false);
});

test("skips generated paths and sidecars", () => {
  const diff = [
    "diff --git a/packages/a/src/x.mjs b/packages/a/src/x.mjs",
    "--- a/packages/a/src/x.mjs",
    "+++ b/packages/a/src/x.mjs",
    "@@ -0,0 +1 @@",
    "+src",
    "diff --git a/packages/a/dist/bundle.js b/packages/a/dist/bundle.js",
    "--- a/packages/a/dist/bundle.js",
    "+++ b/packages/a/dist/bundle.js",
    "@@ -0,0 +1 @@",
    "+built",
    "diff --git a/Scripts/Foo.cs.uid b/Scripts/Foo.cs.uid",
    "--- a/Scripts/Foo.cs.uid",
    "+++ b/Scripts/Foo.cs.uid",
    "@@ -0,0 +1 @@",
    "+uid",
  ].join("\n");

  assert.deepEqual([...parseChangedLines(diff).keys()], ["packages/a/src/x.mjs"]);
  assert.deepEqual([...parseDiffLines(diff).removed.keys()], ["packages/a/src/x.mjs"]);
});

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
    "-a",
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

test("records the original-state lines a diff removes, per post-image path", () => {
  const { added, removed } = parseDiffLines(SPECIAL_PATH_DIFF);

  assert.deepEqual(
    [...removed.values()].map((lines) => [...lines]),
    [[1], []],
  );
  assert.equal(removed.has("gone.md"), false);
  assert.deepEqual([...removed.keys()], [...added.keys()]);
});

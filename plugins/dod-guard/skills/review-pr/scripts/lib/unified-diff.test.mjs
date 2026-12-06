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
  assert.deepEqual([...changed.get("gone.md")], []);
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

test("records the original-state lines a diff removes, per post-image path and per deleted file", () => {
  const { added, removed } = parseDiffLines(SPECIAL_PATH_DIFF);

  assert.deepEqual(
    [...removed.values()].map((lines) => [...lines]),
    [[1], [1], []],
  );
  assert.deepEqual([...removed.get("gone.md")], [1]);
  assert.deepEqual([...removed.keys()], [...added.keys()]);
});

test("keys a deleted file by its old path, without a final-state line", () => {
  const diff = [
    "diff --git a/docs/old.md b/docs/old.md",
    "deleted file mode 100644",
    "--- a/docs/old.md",
    "+++ /dev/null",
    "@@ -1,2 +0,0 @@",
    "-a",
    "-b",
    "diff --git a/src/app.js b/src/app.js",
    "--- a/src/app.js",
    "+++ b/src/app.js",
    "@@ -1,0 +2 @@",
    "+c",
  ].join("\n");

  const { added, removed, deleted } = parseDiffLines(diff);

  assert.deepEqual([...removed.get("docs/old.md")], [1, 2]);
  assert.deepEqual([...added.get("docs/old.md")], []);
  assert.deepEqual([...added.get("src/app.js")], [2]);
  assert.deepEqual([...removed.get("src/app.js")], []);
  assert.deepEqual(deleted, ["docs/old.md"]);
});

test("drops the removed lines of a deleted generated file", () => {
  const diff = [
    "diff --git a/packages/a/dist/old.js b/packages/a/dist/old.js",
    "deleted file mode 100644",
    "--- a/packages/a/dist/old.js",
    "+++ /dev/null",
    "@@ -1 +0,0 @@",
    "-built",
  ].join("\n");

  const { added, removed, deleted } = parseDiffLines(diff);

  assert.equal(added.size + removed.size + deleted.length, 0);
});

test("a created file does not take the path of the file deleted before it", () => {
  const diff = [
    "diff --git a/a.md b/a.md",
    "deleted file mode 100644",
    "--- a/a.md",
    "+++ /dev/null",
    "@@ -1 +0,0 @@",
    "-gone",
    "diff --git a/b.md b/b.md",
    "new file mode 100644",
    "--- /dev/null",
    "+++ b/b.md",
    "@@ -0,0 +1 @@",
    "+new",
  ].join("\n");

  const { added, removed } = parseDiffLines(diff);

  assert.deepEqual([...removed.get("a.md")], [1]);
  assert.deepEqual([...added.get("a.md")], []);
  assert.deepEqual([...added.get("b.md")], [1]);
  assert.deepEqual([...removed.get("b.md")], []);
});

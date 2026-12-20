import assert from "node:assert/strict";
import test from "node:test";
import { findingsFixture } from "./review-pr.test-support.mjs";
import { reviewSlots } from "./review-slots.mjs";
import { parseDiffLines } from "./unified-diff.mjs";

const { PBI } = findingsFixture;

// The lines Git writes for each kind of change that adds no line of text.
const trim = (path) => [`diff --git a/${path} b/${path}`, `--- a/${path}`, `+++ b/${path}`, "@@ -3 +2,0 @@", "-old"];
const rename = (from, to) => [
  `diff --git a/${from} b/${to}`,
  "similarity index 100%",
  `rename from ${from}`,
  `rename to ${to}`,
];
const modeChange = (path, from, to) => [`diff --git a/${path} b/${path}`, `old mode ${from}`, `new mode ${to}`];
const replacedImage = (path) => [
  `diff --git a/${path} b/${path}`,
  "index 1111111..2222222 100644",
  `Binary files a/${path} and b/${path} differ`,
];
const addedImage = (path) => [
  `diff --git a/${path} b/${path}`,
  "new file mode 100644",
  "index 0000000..3333333",
  `Binary files /dev/null and b/${path} differ`,
];
const addedEmpty = (path) => [`diff --git a/${path} b/${path}`, "new file mode 100644", "index 0000000..e69de29"];
const deletion = (path) => [
  `diff --git a/${path} b/${path}`,
  "deleted file mode 100644",
  `--- a/${path}`,
  "+++ /dev/null",
  "@@ -1 +0,0 @@",
  "-old",
];
const addition = (path) => [
  `diff --git a/${path} b/${path}`,
  `--- a/${path}`,
  `+++ b/${path}`,
  "@@ -0,0 +1 @@",
  "+new",
];

function slotsOf(...changes) {
  const { added, deleted, quiet } = parseDiffLines(changes.flat().join("\n"));
  const slots = reviewSlots({ changedLines: added, deletedPaths: deleted, quietFiles: quiet, pbi: PBI, subIssues: [] });
  return slots.map(({ slot, text }) => [slot, text]);
}

const CRITERION = ["criterion:1", "AC-01 The review posts once"];

test("E1: a kept file that only loses lines gets a slot before the criterion", () => {
  const [first, second] = slotsOf(trim("src/a.js"));
  assert.deepEqual(first, ["file:src/a.js", "src/a.js (only removes lines)"]);
  assert.equal(second[0], "criterion:1");
});

test("E2: a pure rename gets a slot that names the old path", () => {
  const [first, second] = slotsOf(rename("docs/old.md", "docs/new.md"));
  assert.deepEqual(first, ["file:docs/new.md", "docs/new.md (renamed from docs/old.md)"]);
  assert.equal(second[0], "criterion:1");
});

test("E2: a rename that also trims lines is still described as a rename", () => {
  const diff = [...rename("docs/old.md", "docs/new.md"), ...trim("docs/new.md").slice(1)];
  assert.deepEqual(slotsOf(diff)[0], ["file:docs/new.md", "docs/new.md (renamed from docs/old.md)"]);
});

test("E3: a mode change gets a slot that names both modes", () => {
  const [first] = slotsOf(modeChange("run.sh", "100644", "100755"));
  assert.deepEqual(first, ["file:run.sh", "run.sh (mode changed from 100644 to 100755)"]);
});

test("E4: a replaced image, an added image and an added empty file each get a slot, in diff order", () => {
  const slots = slotsOf(replacedImage("b/icon.png"), addedImage("b/logo.png"), addedEmpty("src/__init__.py"));
  assert.deepEqual(slots.slice(0, 3), [
    ["file:b/icon.png", "b/icon.png (changed, no lines to show)"],
    ["file:b/logo.png", "b/logo.png (added, no lines to show)"],
    ["file:src/__init__.py", "src/__init__.py (added, no lines to show)"],
  ]);
  assert.equal(slots.length, 4);
});

test("a file with an added line keeps its plain slot, even when it was renamed or had its mode changed", () => {
  const renamed = [...rename("a.js", "b.js"), "--- a/a.js", "+++ b/b.js", "@@ -1 +1 @@", "-x", "+y"];
  assert.deepEqual(slotsOf(renamed)[0], ["file:b.js", "b.js"]);
  const moded = [
    ...modeChange("run.sh", "100644", "100755"),
    "--- a/run.sh",
    "+++ b/run.sh",
    "@@ -1 +1 @@",
    "-x",
    "+y",
  ];
  assert.deepEqual(slotsOf(moded)[0], ["file:run.sh", "run.sh"]);
});

test("files with added lines come first, then deleted files, then the files with no added line, then the criteria", () => {
  const slots = slotsOf(
    rename("docs/old.md", "docs/new.md"),
    deletion("gone.md"),
    addition("src/b.js"),
    trim("src/a.js"),
  );
  assert.deepEqual(
    slots.map(([slot]) => slot),
    ["file:src/b.js", "file:gone.md", "file:docs/new.md", "file:src/a.js", "criterion:1"],
  );
  assert.deepEqual(slots.at(-1), CRITERION);
});

test("a file that Git writes as a deletion and a creation of the same path gets one plain slot", () => {
  const created = addition("link");
  created.splice(1, 0, "new file mode 120000");
  assert.deepEqual(
    slotsOf(deletion("link"), created).map(([slot]) => slot),
    ["file:link", "criterion:1"],
  );
});

test("a diff with no changed file is still refused", () => {
  const refusal = { message: "The diff names no changed files (generated files and sidecars are skipped)" };
  assert.throws(() => slotsOf([]), refusal);
});

test("a diff of only generated files and sidecars that change without an added line is still refused", () => {
  const refusal = { message: "The diff names no changed files (generated files and sidecars are skipped)" };
  const changes = [
    rename("packages/a/dist/old.js", "packages/a/dist/new.js"),
    modeChange("Scripts/Foo.cs.uid", "100644", "100755"),
    replacedImage("art/icon.png.import"),
    trim("packages/a/dist/b.js"),
  ];
  assert.throws(() => slotsOf(...changes), refusal);
});

test("a path that Git quotes is decoded in a rename", () => {
  const quoted = [
    'diff --git "a/docs/old.md" "b/docs/\\303\\274.md"',
    "similarity index 100%",
    "rename from docs/old.md",
    'rename to "docs/\\303\\274.md"',
  ];
  const umlaut = String.fromCharCode(0xfc);
  assert.deepEqual(slotsOf(quoted)[0], [`file:docs/${umlaut}.md`, `docs/${umlaut}.md (renamed from docs/old.md)`]);
});

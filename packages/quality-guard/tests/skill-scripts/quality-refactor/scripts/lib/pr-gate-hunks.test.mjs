import assert from "node:assert/strict";
import test from "node:test";

import { parseHunks } from "#quality-guard-pr-gate-hunks";

const diff = (...lines) => `${lines.join("\n")}\n`;

test("hunks keep each removed and added line", () => {
  const output = diff(
    "diff --git a/src/a.js b/src/a.js",
    "--- a/src/a.js",
    "+++ b/src/a.js",
    "@@ -2 +2 @@ fn",
    "-old();",
    "+new();",
    "@@ -5,0 +6,2 @@",
    "+x();",
    "+y();",
  );
  assert.deepEqual(parseHunks(output).get("src/a.js"), [
    {
      base: { start: 2, lines: ["old();"] },
      head: { start: 2, lines: ["new();"] },
    },
    {
      base: { start: 5, lines: [] },
      head: { start: 6, lines: ["x();", "y();"] },
    },
  ]);
});

test("renames key by new path, deletions by old path", () => {
  const output = diff(
    "diff --git a/old/a.js b/new/a.js",
    "--- a/old/a.js",
    "+++ b/new/a.js",
    "@@ -1 +0,0 @@",
    "--- gone",
    "diff --git a/b.js b/b.js",
    "--- a/b.js",
    "+++ /dev/null",
    "@@ -1 +0,0 @@",
    "-b();",
    "diff --git a/c d.js b/c d.js",
    "--- /dev/null",
    "+++ b/c d.js\t",
    "@@ -0,0 +1 @@",
    "+c();",
  );
  const hunks = parseHunks(output);
  assert.deepEqual([...hunks.keys()], ["new/a.js", "b.js", "c d.js"]);
  assert.deepEqual(hunks.get("new/a.js")[0].base.lines, ["-- gone"]);
  assert.deepEqual(hunks.get("c d.js")[0].head, { start: 1, lines: ["c();"] });
});

test("quoted header names are read back and keyed without the prefix", () => {
  const output = diff(
    'diff --git "a/src/caf\\303\\251 menu.mjs" "b/src/caf\\303\\251 menu.mjs"',
    '--- "a/src/caf\\303\\251 menu.mjs"\t',
    '+++ "b/src/caf\\303\\251 menu.mjs"\t',
    "@@ -1 +1 @@",
    "-old();",
    "+new();",
    'diff --git a/src/plain name.mjs "b/src/n\\303\\251 name.mjs"',
    "--- a/src/plain name.mjs\t",
    '+++ "b/src/n\\303\\251 name.mjs"\t',
    "@@ -1 +1 @@",
    "-x();",
    "+y();",
    'diff --git "a/src/gon\\303\\251.mjs" b/src/gon\\303\\251.mjs',
    '--- "a/src/gon\\303\\251.mjs"',
    "+++ /dev/null",
    "@@ -1 +0,0 @@",
    "-z();",
  );
  const hunks = parseHunks(output);
  assert.deepEqual(
    [...hunks.keys()],
    ["src/caf\u00e9 menu.mjs", "src/n\u00e9 name.mjs", "src/gon\u00e9.mjs"],
  );
  assert.deepEqual(hunks.get("src/caf\u00e9 menu.mjs")[0].head.lines, [
    "new();",
  ]);
});

test("a pure rename has no hunks", () => {
  const output = diff(
    "diff --git a/x.js b/y.js",
    "similarity index 100%",
    "rename from x.js",
    "rename to y.js",
  );
  assert.equal(parseHunks(output).size, 0);
});

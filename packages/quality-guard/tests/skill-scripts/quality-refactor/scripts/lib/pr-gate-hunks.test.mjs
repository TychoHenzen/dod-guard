import assert from "node:assert/strict";
import test from "node:test";

import { parseHunks } from "../../../../../skills/quality-refactor/scripts/lib/pr-gate-hunks.mjs";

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

test("a pure rename has no hunks", () => {
  const output = diff(
    "diff --git a/x.js b/y.js",
    "similarity index 100%",
    "rename from x.js",
    "rename to y.js",
  );
  assert.equal(parseHunks(output).size, 0);
});

// File and partial-type lengths through a real scan, so the scanner's own file
// loader decides how many lines a file has.

import assert from "node:assert/strict";
import { test } from "node:test";
import { ruleViolations, tempTree } from "./formatter-width-test-support.mjs";

const numbered = (count) =>
  Array.from({ length: count }, (_, i) => `v${i} = ${i}`).join("\n");

function fileLength(t, source) {
  const root = tempTree(t, { "a.py": source });
  return ruleViolations(root, "file-length").map((v) => [
    v.severity,
    v.message,
  ]);
}

test("a 300-line file ending in a newline is 300 lines at medium", (t) => {
  assert.deepEqual(fileLength(t, `${numbered(300)}\n`), [
    ["medium", "file is 300 lines"],
  ]);
});

test("a 300-line CRLF file ending in a newline is 300 lines", (t) => {
  const source = `${numbered(300)}\n`.replaceAll("\n", "\r\n");
  assert.deepEqual(fileLength(t, source), [["medium", "file is 300 lines"]]);
});

test("a 300-line file without a final newline is still 300 lines", (t) => {
  assert.deepEqual(fileLength(t, numbered(300)), [
    ["medium", "file is 300 lines"],
  ]);
});

test("a blank last line still counts", (t) => {
  assert.deepEqual(fileLength(t, `${numbered(300)}\n\n`), [
    ["high", "file is 301 lines"],
  ]);
});

// 150 lines, each ending in a newline.
function boardPart(prefix) {
  const members = Array.from(
    { length: 146 },
    (_, i) => `    public int ${prefix}${i}() => ${i};`,
  );
  const head = ["namespace Game;", "public partial class Board", "{"];
  return `${[...head, ...members, "}"].join("\n")}\n`;
}

test("two 150-line partial files total 300 lines", (t) => {
  const root = tempTree(t, {
    "Board.cs": boardPart("A"),
    "Board.Moves.cs": boardPart("B"),
  });
  const messages = ruleViolations(root, "partial-type-length").map(
    (v) => v.message,
  );
  const expected = "partial class Board spans 2 files totaling 300 lines";
  assert.deepEqual(messages, [expected, expected]);
});

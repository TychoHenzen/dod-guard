import assert from "node:assert/strict";
import { test } from "node:test";
import {
  placeBase,
  placeHead,
} from "../../../../../skills/quality-refactor/scripts/lib/pr-gate-anchor.mjs";

const side = (start, ...lines) => ({ start, lines });
// Base 13 replaced, base 17-20 cut to one line, one line added after base 30.
const HUNKS = [
  { base: side(13, "ns Old;"), head: side(13, "ns New;") },
  { base: side(17, "a", "b", "c", "d"), head: side(17, "  e  ") },
  { base: side(30), head: side(28, "f") },
];

test("an unchanged base line maps to its HEAD line", () => {
  assert.deepEqual(placeBase(HUNKS, 12), { line: 12 });
  assert.deepEqual(placeBase(HUNKS, 16), { line: 16 });
  assert.deepEqual(placeBase(HUNKS, 21), { line: 18 });
  assert.deepEqual(placeBase(HUNKS, 30), { line: 27 });
  assert.deepEqual(placeBase(HUNKS, 31), { line: 29 });
  assert.deepEqual(placeBase([], 7), { line: 7 });
});

test("a changed line names its hunk and trimmed text", () => {
  assert.deepEqual(placeBase(HUNKS, 13), { hunk: 0, text: "ns Old;" });
  assert.deepEqual(placeBase(HUNKS, 18), { hunk: 1, text: "b" });
  assert.deepEqual(placeHead(HUNKS, 17), { hunk: 1, text: "e" });
  assert.deepEqual(placeHead(HUNKS, 28), { hunk: 2, text: "f" });
  assert.deepEqual(placeHead(HUNKS, 18), { line: 18 });
});

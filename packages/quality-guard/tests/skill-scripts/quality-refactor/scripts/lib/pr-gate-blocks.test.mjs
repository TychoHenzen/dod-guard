import assert from "node:assert/strict";
import test from "node:test";

import {
  bloat,
  classify,
  hunk,
  modified,
  side,
} from "./pr-gate-test-support.mjs";

const at = (list) => list.map((f) => `${f.file}:${f.line}`);
const lines = (text, count) => Array.from({ length: count }, () => text);

// A bloated block whose first line is the generic XML doc opener.
const doc = (word, count) => ["/// <summary>", ...lines(word, count - 1)];

// A comment block of `count` lines deleted from Old.cs, and `added` written
// into a new file.
const swapped = (count, added) => {
  const gone = hunk(side(3, ...doc("/// a", count)), side(2));
  const created = [hunk(side(0), side(1, ...added))];
  const files = [
    modified("Old.cs", [gone]),
    { path: "New.cs", basePath: null, hunks: created },
  ];
  const head = [bloat("New.cs", 1, added.length)];
  return classify(head, [bloat("Old.cs", 3, count)], files);
};

test("a deleted block does not absorb another with the same opener", () => {
  for (const added of [doc("/// b", 9), doc("/// b", 7)]) {
    const result = swapped(7, added);
    assert.deepEqual(at(result.fresh), ["New.cs:1"]);
    assert.deepEqual(at(result.resolved), ["Old.cs:3"]);
    assert.deepEqual(result.moved, []);
  }
});

test("a block moved whole to another file is moved", () => {
  const result = swapped(7, doc("/// a", 7));
  assert.equal(result.moved.length, 1);
  assert.deepEqual(result.fresh, []);
});

// Line 3 of a.cs goes, and the same line of b.cs arrives.
const across = (removed, added) => [
  modified("a.cs", [hunk(side(3, ...removed), side(2))]),
  modified("b.cs", [hunk(side(2), side(3, ...added))]),
];

const notMoved = (result) => {
  assert.equal(result.fresh.length, 1);
  assert.deepEqual(result.moved, []);
};

test("a symbol does not vouch for a different comment block", () => {
  const inRun = (file) => ({ ...bloat(file, 3, 7), symbol: "Run" });
  const files = across(doc("/// a", 7), doc("/// b", 7));
  notMoved(classify([inRun("b.cs")], [inRun("a.cs")], files));
});

test("a block that runs past its hunk is not a move", () => {
  const files = across(["/// <summary>"], ["/// <summary>"]);
  notMoved(classify([bloat("b.cs", 3, 7)], [bloat("a.cs", 3, 7)], files));
});

// A ten-line comment starting on line 2 loses or gains its first line.
const resized = (headSize, change) => {
  const files = [modified("a.cs", [change])];
  const head = [bloat("a.cs", 2, headSize)];
  return classify(head, [bloat("a.cs", 2, 10)], files);
};

const stillThere = (result, grown) => {
  assert.equal(result.existing.length, 1);
  assert.deepEqual(result.fresh, []);
  assert.deepEqual(result.resolved, []);
  assert.equal(result.worsened.length, grown);
};

test("a bloated comment with its first line cut stays pre-existing", () => {
  stillThere(resized(9, hunk(side(2, "// first"), side(1))), 0);
});

test("a line added atop a bloated comment makes it grow, not new", () => {
  stillThere(resized(11, hunk(side(1), side(2, "// first"))), 1);
});

test("a comment ending inside its hunk does not pair with the next", () => {
  const cut = hunk(side(2, ...lines("// x", 5), "y();"), side(1));
  const files = [modified("a.cs", [cut])];
  const base = [bloat("a.cs", 2, 5)];
  const result = classify([bloat("a.cs", 2, 6)], base, files);
  assert.equal(result.fresh.length, 1);
  assert.equal(result.resolved.length, 1);
});

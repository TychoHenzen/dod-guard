import assert from "node:assert/strict";
import test from "node:test";

import { findingKey } from "#quality-guard-pr-gate-key";
import { classify, finding, hunk, side } from "./pr-gate-test-support.mjs";

const at = (list) => list.map((f) => `${f.file}:${f.line}`);
const nums = (list) => list.map((f) => f.line).sort((a, b) => a - b);
const lines = (text, count) => Array.from({ length: count }, () => text);
const change = (path, basePath, hunks) => ({ path, basePath, hunks });
const edit = (path, hunks) => change(path, path, hunks);

// "16:107 17:109" is a long line on line 16 of 107 chars, then one on line 17.
const longs = (file, spec) =>
  spec.split(" ").map((entry) => {
    const [line, n] = entry.split(":").map(Number);
    const message = `line is ${n} chars (width 80)`;
    return finding({ file, line, message, metric: n });
  });

// A comment block cut from four lines to one: every long line below the cut
// sits three lines higher at HEAD than at the merge base.
test("a block cut above long lines leaves the lines below paired", () => {
  const hunks = [
    hunk(side(13, "ns Old;"), side(13, "ns New;")),
    hunk(side(17, ...lines("/// b", 4)), side(17, "/// h")),
  ];
  const files = [change("new/Saved.cs", "old/Saved.cs", hunks)];
  const was = "16:107 17:109 18:119 19:120 35:115 36:117 257:108";
  const head = longs("new/Saved.cs", "16:107 17:105 32:115 33:117 254:108");
  const result = classify(head, longs("old/Saved.cs", was), files);
  assert.deepEqual(nums(result.existing), [16, 17, 32, 33, 254]);
  assert.deepEqual(nums(result.resolved), [18, 19]);
  assert.deepEqual(result.fresh, []);
  assert.deepEqual(result.worsened, []);
});

const bloat = (file, line, n) => {
  const advice = "keep the why, cut the rest";
  const message = `${n}-line comment over 3 line(s) of code - ${advice}`;
  return finding({ file, line, rule: "comment-bloat", message, metric: n });
};

test("a comment cut in place is not a move into a new file", () => {
  const cut = hunk(side(11, ...lines("/// x", 8)), side(11, "/// y", "/// z"));
  const body = ["using X;", "/// <summary>", ...lines("/// u", 4)];
  const files = [
    edit("Baseline.cs", [cut]),
    change("Ui.cs", null, [hunk(side(0), side(1, ...body))]),
  ];
  const base = [bloat("Baseline.cs", 10, 10)];
  const result = classify([bloat("Ui.cs", 7, 7)], base, files);
  assert.deepEqual(at(result.resolved), ["Baseline.cs:10"]);
  assert.deepEqual(at(result.fresh), ["Ui.cs:7"]);
  assert.deepEqual(result.moved, []);
});

const dup = (file, line, sites) => {
  const message = `6-line block duplicated at ${sites}`;
  return finding({ file, line, rule: "duplicate-block", message, metric: 2 });
};

test("renamed duplicate blocks pair by spot when their sites reorder", () => {
  const cut = [hunk(side(3, "a", "b"), side(2))];
  const files = [
    change("D/Sign.cs", "C/Sign.cs", cut),
    change("D/Hud.cs", "U/Hud.cs", cut),
  ];
  const was = "C/Sign.cs:90, U/Hud.cs:38";
  const now = "D/Hud.cs:36, D/Sign.cs:88";
  const base = [dup("C/Sign.cs", 90, was), dup("U/Hud.cs", 38, was)];
  const head = [dup("D/Sign.cs", 88, now), dup("D/Hud.cs", 36, now)];
  const result = classify(head, base, files);
  assert.equal(result.existing.length, 2);
  assert.deepEqual(result.fresh, []);
  assert.deepEqual(result.resolved, []);
  // Reordered sites change the key, so only the shared spot pairs them.
  const renamed = dup("D/Sign.cs", 90, "D/Sign.cs:90, D/Hud.cs:38");
  assert.notEqual(findingKey(renamed), findingKey(head[0]));
});

const carried = (text) => {
  const gone = edit("a.cs", [hunk(side(5, "x(a);"), side(4))]);
  const came = edit("b.cs", [hunk(side(1), side(2, text))]);
  const head = [finding({ file: "b.cs", line: 2 })];
  return classify(head, [finding({ line: 5 })], [gone, came]);
};

test("a long line moves to another file only with the same text", () => {
  const same = carried("x(a);");
  assert.equal(same.moved.length, 1);
  assert.deepEqual(same.fresh, []);
  assert.deepEqual(same.resolved, []);
  const edited = carried("x(b);");
  assert.deepEqual(edited.moved, []);
  assert.equal(edited.fresh.length, 1);
  assert.equal(edited.resolved.length, 1);
});

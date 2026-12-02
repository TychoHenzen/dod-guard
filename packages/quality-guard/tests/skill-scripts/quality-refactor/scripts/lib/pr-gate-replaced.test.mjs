import assert from "node:assert/strict";
import test from "node:test";

import {
  classify,
  finding,
  hunk,
  modified,
  side,
} from "./pr-gate-test-support.mjs";

const metrics = (list) => list.map((f) => f.metric);

// "100a" is a long line of 100 chars whose text is "a".
const parse = (spec) =>
  spec.split(" ").map((entry, index) => {
    const n = Number.parseInt(entry, 10);
    const severity = n > 120 ? "high" : "medium";
    const message = `line is ${n} chars (width 80)`;
    const line = index + 1;
    const long = finding({ line, message, metric: n, severity });
    return { long, text: entry.slice(String(n).length) };
  });

// Long lines of the merge base replaced, in one hunk, by those of HEAD.
const replaced = (was, now) => {
  const base = parse(was);
  const head = parse(now);
  const texts = (list) => side(1, ...list.map((each) => each.text));
  const files = [modified("a.cs", [hunk(texts(base), texts(head))])];
  const longs = (list) => list.map((each) => each.long);
  return classify(longs(head), longs(base), files);
};

test("a hunk pairs by measure, so a shorter line reports no growth", () => {
  const result = replaced("100a 119b", "117c");
  assert.deepEqual(metrics(result.resolved), [100]);
  assert.deepEqual(result.worsened, []);
  assert.deepEqual(result.fresh, []);
});

test("a hunk pairs equal text before measure", () => {
  const result = replaced("119b 100a", "117a");
  assert.deepEqual(metrics(result.resolved), [119]);
  assert.deepEqual(metrics(result.worsened), [117]);
});

test("a new heavier line does not hide behind a lighter one", () => {
  const result = replaced("100a", "130c 101b");
  assert.deepEqual(metrics(result.fresh), [130]);
  assert.deepEqual(metrics(result.worsened), [101]);
});

test("a move within a file prefers equal text", () => {
  const long = (line, metric) => finding({ line, metric, symbol: "run" });
  const gone = hunk(side(1, "x(b);", "x(a);"), side(0));
  const came = hunk(side(9), side(8, "x(a);"));
  const files = [modified("a.cs", [gone, came])];
  const base = [long(1, 120), long(2, 110)];
  const result = classify([long(8, 115)], base, files);
  assert.deepEqual(metrics(result.resolved), [120]);
  assert.deepEqual(metrics(result.worsened), [115]);
});

test("an entry point finding survives a line added atop its manifest", () => {
  const rule = "test-entrypoint";
  const missing = finding({ file: "pyproject.toml", rule, metric: 1 });
  const added = hunk(side(0), side(1, "# a"));
  const files = [modified("pyproject.toml", [added])];
  const result = classify([missing], [missing], files);
  assert.equal(result.existing.length, 1);
  assert.deepEqual(result.fresh, []);
});

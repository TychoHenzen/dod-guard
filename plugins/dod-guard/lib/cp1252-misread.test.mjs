// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { test } from "node:test";
import { misreadProblem } from "./cp1252-misread.mjs";
import { checkText } from "./harness/github-text-run.mjs";

// Built from code points, so this file holds only ASCII and no editor can re-encode a sample.
const chars = (...codes) => String.fromCodePoint(...codes);

const MISREAD_EMOJI = chars(0xf0, 0x178, 0x2dc, 0x20ac);

test("names the line and code points of a misread emoji", () => {
  const problem = misreadProblem(`first\n${MISREAD_EMOJI}`, "body.md");
  assert.ok(problem.includes("body.md line 2 holds U+00F0 U+0178 U+02DC U+20AC, which is UTF-8 text read as cp1252"));
});

test("finds a misread accent, dash, byte-order mark and unmapped byte", () => {
  const samples = [
    [0xc3, 0xa9],
    [0xe2, 0x20ac, 0x201d],
    [0xef, 0xbb, 0xbf],
    [0xe2, 0x20ac, 0x9d],
  ];
  for (const codes of samples) {
    assert.notEqual(misreadProblem(chars(...codes)), null, codes.join(" "));
  }
});

test("passes real text", () => {
  const samples = [[0x1f600], [0x63, 0x61, 0x66, 0xe9], [0xdf, 0x201c], [0x2014], [0xe0, 0xa0, 0xbb]];
  for (const codes of samples) {
    assert.equal(misreadProblem(chars(...codes)), null, codes.join(" "));
  }
});

test("the check CLI exits 1 on a misread emoji and 0 on a real one", () => {
  const misread = checkText("comment", MISREAD_EMOJI);
  assert.equal(misread.status, 1);
  assert.equal(misread.out.ok, false);
  assert.ok(misread.out.problem.includes("line 1 holds U+00F0 U+0178"));

  const real = checkText("comment", chars(0x1f600));
  assert.equal(real.status, 0);
  assert.equal(real.out.ok, true);
});

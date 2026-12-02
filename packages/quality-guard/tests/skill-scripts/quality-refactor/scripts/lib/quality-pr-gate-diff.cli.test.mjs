import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { lineOf } from "./formatter-width-test-support.mjs";
import {
  git,
  pullRequest,
  runGate,
} from "./quality-pr-gate-cli-test-support.mjs";

const QUOTA_OFF = ["--fix-medium-high=0", "--fix-low=0"];
const LINE_COUNT = 20_000;
const LINE_LENGTH = 70;
const GREW = /grew/;
const REMOVED_ONE = /removed by this pull request \(1\)/;
const FIRST_LONG_LINE = /src\/a\.js:1` line-length/;

// 20000 lines of 70 characters make a patch of about 1.4 MB. Without a larger
// buffer than spawnSync's 1 MB default, the patch read fails with ENOBUFS and
// the gate exits 2.
test("a diff over 1 MB is still judged", (t) => {
  const lines = Array.from({ length: LINE_COUNT }, () => lineOf(LINE_LENGTH));
  const repo = pullRequest(t, {
    base: "x();\n",
    head: { "src/a.js": "y();\n", "data.txt": `${lines.join("\n")}\n` },
  });
  const result = runGate(repo, ...QUOTA_OFF);
  assert.equal(result.status, 0, result.stderr);
});

// Cutting the first long line shifts the two below it up by one. Pairing by
// rank in the file reads that as the second long line growing and the first
// one being removed.
test("a renamed file that lost a line above long lines", (t) => {
  const tail = "a();\nb();\nc();\nd();\ne();\nf();\n";
  const repo = pullRequest(t, {
    base: `${lineOf(90)}\n${lineOf(85)}\n${lineOf(95)}\n${tail}`,
    head: `${lineOf(85)}\n${lineOf(95)}\n${tail}`,
  });
  git(repo, "mv", "src", "lib");
  git(repo, "commit", "-q", "-m", "rename");
  const result = runGate(repo, ...QUOTA_OFF);
  assert.equal(result.status, 0, result.stderr);
  const report = readFileSync(result.report, "utf8");
  assert.doesNotMatch(report, GREW);
  assert.match(report, REMOVED_ONE);
  assert.match(report, FIRST_LONG_LINE);
});

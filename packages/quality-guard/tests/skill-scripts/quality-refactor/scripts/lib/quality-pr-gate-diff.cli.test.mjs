import assert from "node:assert/strict";
import test from "node:test";
import { lineOf } from "./formatter-width-test-support.mjs";
import { pullRequest, runGate } from "./quality-pr-gate-cli-test-support.mjs";

const QUOTA_OFF = ["--fix-medium-high=0", "--fix-low=0"];
const LINE_COUNT = 20_000;
const LINE_LENGTH = 70;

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

import assert from "node:assert/strict";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { writeTree } from "./formatter-width-test-support.mjs";
import {
  IGNORE_REPORTS,
  TWELVE_LINE_FUNCTION,
} from "./git-ignored-test-support.mjs";
import { pullRequest, runGate } from "./quality-pr-gate-cli-test-support.mjs";

// No biome.json in this repository, so a 90-character line is a medium
// finding at the scanner's fallback width, and cutting it meets the
// cleanup quota.
const LONG_LINE = `export const label = "${"x".repeat(90)}";\n`;
const IGNORED_COPY_PATH = /reports\/copy\.mjs/;

function outcome(result) {
  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
    report: readFileSync(result.report, "utf8"),
  };
}

test("an ignored copy of a changed file's code leaves the gate as CI", (t) => {
  const repo = pullRequest(t, {
    base: {
      ".gitignore": IGNORE_REPORTS,
      "src/a.mjs": `${LONG_LINE}${TWELVE_LINE_FUNCTION}`,
    },
    head: { "src/a.mjs": TWELVE_LINE_FUNCTION },
  });
  writeTree(repo, { "reports/copy.mjs": TWELVE_LINE_FUNCTION });
  const withScratch = outcome(runGate(repo));
  rmSync(join(repo, "reports"), { recursive: true, force: true });
  const fresh = outcome(runGate(repo));
  assert.doesNotMatch(JSON.stringify(withScratch), IGNORED_COPY_PATH);
  assert.deepEqual(withScratch, fresh);
  assert.equal(fresh.status, 0, fresh.stderr);
});

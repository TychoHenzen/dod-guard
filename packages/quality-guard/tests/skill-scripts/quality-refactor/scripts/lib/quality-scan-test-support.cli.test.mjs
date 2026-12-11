import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import process from "node:process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { tempTree } from "./formatter-width-test-support.mjs";

const SCANNER = fileURLToPath(
  new URL(
    "../../../../../skills/quality-refactor/scripts/quality-scan.mjs",
    import.meta.url,
  ),
);
const PRODUCTION_FINDING = /^lib\/rows\.mjs: .*parseRow/;

// A helper only tests import, a production export only tests import, and the
// test that imports both.
const PROJECT = {
  "lib/rows.test-support.mjs": "export function makeRow() {\n  return {};\n}\n",
  "lib/rows.mjs": "export function parseRow(text) {\n  return text;\n}\n",
  "lib/rows.test.mjs": [
    'import { parseRow } from "./rows.mjs";',
    'import { makeRow } from "./rows.test-support.mjs";',
    "parseRow(makeRow());",
    "",
  ].join("\n"),
};

function scanProject(t) {
  const root = tempTree(t, PROJECT);
  return spawnSync(
    process.execPath,
    [SCANNER, ".", `--root=${root}`, "--format=json", "--no-config"],
    { encoding: "utf8" },
  );
}

function testOnlyExports(result) {
  return JSON.parse(result.stdout)
    .violations.filter((violation) => violation.rule === "test-only-export")
    .map((violation) => `${violation.file}: ${violation.message}`);
}

test("a test-support helper's export that only tests import is not test-only-export", (t) => {
  const result = scanProject(t);
  assert.equal(result.status, 0, result.stderr);
  const found = testOnlyExports(result);
  assert.equal(
    found.some((finding) => finding.startsWith("lib/rows.test-support.mjs")),
    false,
    found.join("\n"),
  );
});

test("a production export that only tests import keeps its test-only-export", (t) => {
  const result = scanProject(t);
  assert.equal(result.status, 0, result.stderr);
  const found = testOnlyExports(result);
  assert.equal(found.length, 1, found.join("\n"));
  assert.match(found[0], PRODUCTION_FINDING);
});

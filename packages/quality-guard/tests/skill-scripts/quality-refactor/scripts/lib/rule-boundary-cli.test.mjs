import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  A_TS,
  B_PY,
  C_RS,
  EXPECTED,
} from "./rule-boundary-cli-test-support.mjs";

const CLI = fileURLToPath(
  new URL(
    "../../../../../skills/quality-refactor/scripts/quality-scan.mjs",
    import.meta.url,
  ),
);
const RULES = "--rules=else-branch,stateless-method,wildcard-import";
const FINDING_KEYS = [
  "file",
  "line",
  "message",
  "metric",
  "rule",
  "severity",
  "suggestion",
];
const isText = (value) => typeof value === "string" && value.length > 0;

// symbol is optional: a finding outside every function has none, which
// finding-symbol.test.mjs covers. When present it must name a function.
function assertShape(finding) {
  const keys = Object.keys(finding).filter((key) => key !== "symbol");
  assert.deepEqual(keys.sort(), FINDING_KEYS);
  if ("symbol" in finding) {
    assert.ok(isText(finding.symbol));
  }
  assert.equal(finding.severity, "medium");
  assert.ok(Number.isInteger(finding.line) && finding.line > 0);
  assert.ok(typeof finding.metric === "number" && finding.metric > 0);
  assert.ok(isText(finding.message));
  assert.ok(isText(finding.suggestion));
}

test("the CLI reports exactly the four retained findings", async () => {
  const dir = await mkdtemp(join(tmpdir(), "rule-boundary-cli-"));
  try {
    await writeFile(join(dir, "a.ts"), A_TS);
    await writeFile(join(dir, "b.py"), B_PY);
    await writeFile(join(dir, "c.rs"), C_RS);
    const run = spawnSync(
      process.execPath,
      [CLI, dir, `--root=${dir}`, "--format=json", RULES],
      {
        encoding: "utf8",
      },
    );
    assert.equal(run.status, 0, run.stderr);
    const { violations } = JSON.parse(run.stdout);
    assert.deepEqual(
      violations.map((v) => `${v.file}:${v.line}:${v.rule}`).sort(),
      EXPECTED,
    );
    violations.forEach(assertShape);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

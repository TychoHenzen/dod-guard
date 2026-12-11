import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildConfig } from "#quality-guard-config";
import { scan } from "#quality-scan-run";
import { writeTree } from "./formatter-width-test-support.mjs";
import { IGNORE_REPORTS } from "./git-ignored-test-support.mjs";
import { git } from "./quality-pr-gate-cli-test-support.mjs";

// The class is wired only by a scene in a folder git ignores, which a fresh
// checkout never holds.
function deadExportFound(t, inGit) {
  const root = mkdtempSync(join(tmpdir(), "quality-scan-ignored-manifest-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeTree(root, {
    ".gitignore": IGNORE_REPORTS,
    "Scripts/TerminalDisplay.cs": "public class TerminalDisplay {}\n",
  });
  if (inGit) {
    git(root, "init", "-q");
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "base");
  }
  writeTree(root, { "reports/Root.tscn": '[node type="TerminalDisplay"]\n' });
  const options = {
    paths: ["Scripts"],
    root,
    excludes: [],
    testPaths: [],
    rules: ["dead-export"],
  };
  const { violations } = scan(options, buildConfig());
  return violations.some((violation) => violation.rule === "dead-export");
}

test("a scene git ignores does not keep a class alive", (t) => {
  assert.equal(deadExportFound(t, true), true);
});

test("outside git the same scene still keeps the class alive", (t) => {
  assert.equal(deadExportFound(t, false), false);
});

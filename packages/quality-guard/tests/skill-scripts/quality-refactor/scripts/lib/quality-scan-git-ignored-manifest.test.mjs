import assert from "node:assert/strict";
import { test } from "node:test";
import { buildConfig } from "#quality-guard-config";
import { scan } from "#quality-scan-run";
import { IGNORE_REPORTS, project } from "./git-ignored-test-support.mjs";

// The class is wired only by a scene in a folder git ignores, which a fresh
// checkout never holds.
function deadExportFound(t, inGit) {
  const tracked = {
    ".gitignore": IGNORE_REPORTS,
    "Scripts/TerminalDisplay.cs": "public class TerminalDisplay {}\n",
  };
  const scratch = { "reports/Root.tscn": '[node type="TerminalDisplay"]\n' };
  const root = project(t, { inGit, tracked, scratch });
  const rules = ["dead-export"];
  const options = { paths: ["Scripts"], root, rules };
  const config = buildConfig();
  const { violations } = scan(
    { ...options, excludes: [], testPaths: [] },
    config,
  );
  return violations.some((violation) => violation.rule === "dead-export");
}

test("a scene git ignores does not keep a class alive", (t) => {
  assert.equal(deadExportFound(t, true), true);
});

test("outside git the same scene still keeps the class alive", (t) => {
  assert.equal(deadExportFound(t, false), false);
});

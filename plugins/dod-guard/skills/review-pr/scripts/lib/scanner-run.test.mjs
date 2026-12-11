import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { scanToFile } from "./scanner-run.mjs";

const REPOSITORY = fileURLToPath(new URL("../../../../../../", import.meta.url));
const SCANNER = resolve(REPOSITORY, "packages/quality-guard/skills/quality-refactor/scripts/quality-scan.mjs");
const UNUSED_FUNCTION = "function unusedThing() {\n  return 1;\n}\n";

// `out/` is git-ignored. `src/layout/` ends in "out/", so an --exclude fragment
// built from the ignored folder's name would drop it too.
function repositoryWithIgnoredOut() {
  const root = mkdtempSync(join(tmpdir(), "scanner-run-"));
  execFileSync("git", ["init", "-q", root]);
  writeFileSync(join(root, ".gitignore"), "out/\n");
  for (const folder of ["out", join("src", "layout")]) {
    mkdirSync(join(root, folder), { recursive: true });
    writeFileSync(join(root, folder, "v.mjs"), UNUSED_FUNCTION);
  }
  return root;
}

test("the review scan leaves out a git-ignored folder and keeps a tracked folder whose path ends in its name", () => {
  const root = repositoryWithIgnoredOut();
  const out = `${root}-scan.json`;
  try {
    const report = scanToFile(SCANNER, root, out);
    const files = new Set(report.violations.map((violation) => violation.file));
    assert.ok(files.has("src/layout/v.mjs"), [...files].join(", "));
    assert.ok(!files.has("out/v.mjs"), [...files].join(", "));
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(out, { force: true });
  }
});

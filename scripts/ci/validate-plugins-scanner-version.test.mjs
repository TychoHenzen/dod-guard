// Runs the real validate-plugins.mjs against this repository with the version
// the code review needs raised above quality-guard's own, so a check that
// exists but is never called from the script cannot pass.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPOSITORY = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const EXIT_VIOLATIONS = 1;

// A module hook that replaces the needed version in the module's source text,
// so the script sees a review that needs a quality-guard nobody has released.
function hooksRaisingTo(raised) {
  const replacement = JSON.stringify(`NEEDED_SCANNER_VERSION = ${JSON.stringify(raised)}`);
  return [
    "export async function load(url, context, next) {",
    "  const result = await next(url, context);",
    '  if (url.endsWith("/review-pr/scripts/lib/scanner-version.mjs")) {',
    `    result.source = String(result.source).replace(/NEEDED_SCANNER_VERSION = "[^"]+"/, ${replacement});`,
    "  }",
    "  return result;",
    "}",
  ].join("\n");
}

function registerFile(dir, raised) {
  const file = join(dir, "register.mjs");
  const hooks = encodeURIComponent(hooksRaisingTo(raised));
  writeFileSync(file, `import { register } from "node:module";\nregister("data:text/javascript,${hooks}");\n`);
  return file;
}

function raisedVersion() {
  const own = JSON.parse(readFileSync(join(REPOSITORY, "packages", "quality-guard", "package.json"), "utf8")).version;
  return `${Number(own.split(".")[0]) + 1}.0.0`;
}

test("validate-plugins fails and names both versions when the review needs an unreleased quality-guard", () => {
  const dir = mkdtempSync(join(tmpdir(), "validate-scanner-version-"));
  try {
    const raised = raisedVersion();
    const register = registerFile(dir, raised);
    const script = join(REPOSITORY, "scripts", "ci", "validate-plugins.mjs");
    const result = spawnSync(process.execPath, [`--import=${pathToFileURL(register).href}`, script], {
      cwd: REPOSITORY,
      encoding: "utf8",
    });
    assert.equal(result.status, EXIT_VIOLATIONS, `${result.stdout}\n${result.stderr}`);
    assert.ok(result.stdout.includes("plugin configuration FAILED"), result.stdout);
    assert.ok(result.stdout.includes(`the review needs quality-guard ${raised} or later`), result.stdout);
    assert.ok(result.stdout.includes("packages/quality-guard/package.json"), result.stdout);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// The plugin configuration check must fail when the code review needs a
// quality-guard version that this commit's quality-guard has not reached, and
// must stay quiet otherwise. The last test runs the real validate-plugins.mjs
// with the needed version raised, so a check that exists but is never called
// from the script cannot pass.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import process from "node:process";
import { after, describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checkScannerVersion } from "./lib/scanner-version-check.mjs";

const REPOSITORY = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const EXIT_VIOLATIONS = 1;
const temps = [];
after(() => {
  for (const dir of temps) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function scratch() {
  const dir = mkdtempSync(join(tmpdir(), "scanner-version-"));
  temps.push(dir);
  return dir;
}

function rootWithQualityGuard(manifest) {
  const root = scratch();
  mkdirSync(join(root, "packages", "quality-guard"), { recursive: true });
  if (manifest !== undefined) {
    writeFileSync(join(root, "packages", "quality-guard", "package.json"), manifest);
  }
  return root;
}

function violationsFor(root, needed) {
  const violations = [];
  const report = (file, message) => violations.push({ file: file.replaceAll("\\", "/"), message });
  if (needed === undefined) {
    checkScannerVersion(root, report);
  } else {
    checkScannerVersion(root, report, needed);
  }
  return violations;
}

const withVersion = (version) => JSON.stringify({ name: "quality-guard", version });

describe("checkScannerVersion", () => {
  it("fails when the review needs 0.9.0 and quality-guard says 0.8.9, naming both", () => {
    const violations = violationsFor(rootWithQualityGuard(withVersion("0.8.9")), "0.9.0");
    assert.equal(violations.length, 1, JSON.stringify(violations));
    assert.ok(violations[0].file.endsWith("packages/quality-guard/package.json"), violations[0].file);
    for (const named of [
      "needs quality-guard 0.9.0 or later",
      "version is 0.8.9",
      "raise quality-guard's version to at least 0.9.0 in the same change",
    ]) {
      assert.ok(violations[0].message.includes(named), violations[0].message);
    }
  });

  it("compares the parts as numbers, so 0.8.10 is newer than 0.8.9 and 0.10.0 is newer than 0.9.0", () => {
    assert.equal(violationsFor(rootWithQualityGuard(withVersion("0.8.9")), "0.8.10").length, 1);
    assert.deepEqual(violationsFor(rootWithQualityGuard(withVersion("0.10.0")), "0.9.0"), []);
  });

  it("passes when quality-guard is at the needed version or ahead of it", () => {
    assert.deepEqual(violationsFor(rootWithQualityGuard(withVersion("0.8.9")), "0.8.9"), []);
    assert.deepEqual(violationsFor(rootWithQualityGuard(withVersion("0.8.9")), "0.8.8"), []);
  });

  it("leaves an unreadable or non-x.y.z quality-guard version to the plugin version checks", () => {
    assert.deepEqual(violationsFor(rootWithQualityGuard(undefined), "0.9.0"), []);
    assert.deepEqual(violationsFor(rootWithQualityGuard("{not json"), "0.9.0"), []);
    assert.deepEqual(violationsFor(rootWithQualityGuard(withVersion("next")), "0.9.0"), []);
  });

  it("fails when the needed version is not x.y.z, so a typo cannot turn the check off", () => {
    const violations = violationsFor(rootWithQualityGuard(withVersion("0.8.9")), "0.9");
    assert.equal(violations.length, 1, JSON.stringify(violations));
    assert.ok(violations[0].message.includes("must be x.y.z"), violations[0].message);
  });

  it("passes on this repository, where quality-guard has reached the version the review needs", () => {
    assert.deepEqual(violationsFor(REPOSITORY), []);
  });
});

// A module hook that replaces the needed version in the module's source text,
// so the real script runs against the real repository with a review that
// needs a quality-guard that has not been released.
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

describe("validate-plugins.mjs", () => {
  it("fails and names both versions when the review needs an unreleased quality-guard", () => {
    const raised = raisedVersion();
    const register = registerFile(scratch(), raised);
    const result = spawnSync(
      process.execPath,
      [`--import=${pathToFileURL(register).href}`, join(REPOSITORY, "scripts", "ci", "validate-plugins.mjs")],
      { cwd: REPOSITORY, encoding: "utf8" },
    );
    assert.equal(result.status, EXIT_VIOLATIONS, `${result.stdout}\n${result.stderr}`);
    assert.ok(result.stdout.includes("plugin configuration FAILED"), result.stdout);
    assert.ok(result.stdout.includes(`the review needs quality-guard ${raised} or later`), result.stdout);
    assert.ok(result.stdout.includes("packages/quality-guard/package.json"), result.stdout);
  });
});

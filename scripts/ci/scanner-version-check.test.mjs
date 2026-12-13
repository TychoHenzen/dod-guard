// The plugin configuration check must fail when the code review needs a
// quality-guard version that this commit's quality-guard has not reached, and
// must stay quiet otherwise.

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { checkScannerVersion } from "./lib/scanner-version-check.mjs";

const REPOSITORY = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const temps = [];
after(() => {
  for (const dir of temps) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function rootWithQualityGuard(manifest) {
  const root = mkdtempSync(join(tmpdir(), "scanner-version-"));
  temps.push(root);
  mkdirSync(join(root, "packages", "quality-guard"), { recursive: true });
  if (manifest !== undefined) {
    writeFileSync(join(root, "packages", "quality-guard", "package.json"), manifest);
  }
  return root;
}

// `needed` is left out to use the version the review really needs.
function violationsFor(root, ...needed) {
  const violations = [];
  checkScannerVersion(
    root,
    (file, message) => violations.push({ file: file.replaceAll("\\", "/"), message }),
    ...needed,
  );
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

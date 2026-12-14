import assert from "node:assert/strict";
import test from "node:test";
import { isVersion, NEEDED_SCANNER_VERSION, versionBelow } from "./scanner-version.mjs";

test("the version the review needs is a plain x.y.z version", () => {
  assert.equal(isVersion(NEEDED_SCANNER_VERSION), true);
});

test("a version below the floor in any part is below it", () => {
  assert.equal(versionBelow("0.8.8", "0.8.9"), true);
  assert.equal(versionBelow("0.7.99", "0.8.0"), true);
  assert.equal(versionBelow("0.99.99", "1.0.0"), true);
});

test("the same version, or a higher one in any part, is not below the floor", () => {
  assert.equal(versionBelow("0.8.9", "0.8.9"), false);
  assert.equal(versionBelow("0.8.10", "0.8.9"), false);
  assert.equal(versionBelow("0.10.0", "0.9.0"), false);
  assert.equal(versionBelow("1.0.0", "0.99.99"), false);
});

test("a version that is not x.y.z is never reported as below the floor", () => {
  for (const version of [undefined, null, "", "0.8", "0.8.9-rc1", "v0.8.8", [], {}]) {
    assert.equal(versionBelow(version, "0.8.9"), false, String(version));
  }
  assert.equal(versionBelow("0.8.8", "next"), false);
  assert.equal(isVersion("0.8"), false);
});

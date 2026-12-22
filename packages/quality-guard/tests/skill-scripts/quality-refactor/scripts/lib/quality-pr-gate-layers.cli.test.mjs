// The gate blocks a layer violation a pull request adds, and lets it declare
// layers, or add and place a package, in one step.

import assert from "node:assert/strict";
import test from "node:test";
import { layers, npmPackage } from "./package-layers-test-support.mjs";
import { pullRequest, runGate } from "./quality-pr-gate-cli-test-support.mjs";

const CONFIG = ".quality-guard.json";
const SOURCE = { "src/a.js": "x();\n" };
const LOW = "low/package.json";
const HIGH = "high/package.json";
const DECLARED = layers(["low"], ["high"]);
const CLEAN = {
  ...SOURCE,
  [CONFIG]: DECLARED,
  [LOW]: npmPackage("low"),
  [HIGH]: npmPackage("high", "low"),
};
const NO_QUOTA = ["--fix-medium-high=0", "--fix-low=0"];
const judge = (t, base, head) =>
  runGate(pullRequest(t, { base, head }), ...NO_QUOTA);

test("a new dependency that points up blocks", (t) => {
  const result = judge(t, CLEAN, { [LOW]: npmPackage("low", "high") });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /low\/package\.json:\d+ layer-direction/);
});

test("moving a package does not excuse the dependency it comes with", (t) => {
  const result = judge(t, CLEAN, {
    [CONFIG]: layers(["high"], ["low"]),
    [LOW]: npmPackage("low", "high"),
  });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /layer-direction/);
});

test("removing the declaration does not excuse the dependency", (t) => {
  const result = judge(t, CLEAN, {
    [CONFIG]: {},
    [LOW]: npmPackage("low", "high"),
  });
  assert.equal(result.status, 1, result.stderr);
});

test("a package can be added and placed in one pull request", (t) => {
  const result = judge(t, CLEAN, {
    [CONFIG]: layers(["low"], ["high", "extra"]),
    "extra/package.json": npmPackage("extra", "low"),
  });
  assert.equal(result.status, 0, result.stderr);
});

test("a package added without a layer blocks", (t) => {
  const result = judge(t, CLEAN, {
    "extra/package.json": npmPackage("extra", "low"),
  });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /extra is in no layer/);
});

test("declaring layers does not block on violations already there", (t) => {
  const base = { ...SOURCE, ...CLEAN, [LOW]: npmPackage("low", "high") };
  const { [CONFIG]: _declared, ...undeclared } = base;
  const result = judge(t, undeclared, {
    [CONFIG]: DECLARED,
    [LOW]: { ...npmPackage("low", "high"), version: "1.0.0" },
  });
  assert.equal(result.status, 0, result.stderr);
});

test("a misspelled name in a new declaration blocks", (t) => {
  const { [CONFIG]: _declared, ...undeclared } = CLEAN;
  const result = judge(t, undeclared, {
    [CONFIG]: layers(["low"], ["hihg", "high"]),
  });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /names hihg/);
});

import assert from "node:assert/strict";
import test from "node:test";
import { row } from "./harness/preflight-checkpoint-rows.mjs";
import { requiredContextRemainder } from "./required-context-rows.mjs";

const checks = (...names) => ({ checks: names.map((context) => ({ context })) });
const NONE_REQUIRED =
  "the base branch's protection lists no required checks, so the preflight checkpoint has none to be complete against";

test("passes when the rows and the required contexts are the same set, in any order", () => {
  const rows = [row("quality-guard", "present"), row("build-test", "skipped")];

  assert.deepEqual(requiredContextRemainder(rows, checks("build-test", "quality-guard")), []);
});

test("names each required context with no row, in the order protection lists them", () => {
  const rows = [row("static-analysis", "present")];
  const protection = checks("build-test", "static-analysis", "plugin-config");

  assert.deepEqual(requiredContextRemainder(rows, protection), [
    "required context build-test has no row in the preflight checkpoint",
    "required context plugin-config has no row in the preflight checkpoint",
  ]);
});

test("names each row the protection does not require, once", () => {
  const rows = [row("build-test", "present"), row("codeql", "present"), row("codeql", "present")];

  assert.deepEqual(requiredContextRemainder(rows, checks("build-test")), [
    "preflight checkpoint has a row for codeql, which the base branch does not require",
  ]);
});

test("takes the contexts list only when the checks list is empty or absent", () => {
  const rows = [row("build-test", "present")];

  assert.deepEqual(requiredContextRemainder(rows, { contexts: ["build-test"] }), []);
  assert.deepEqual(requiredContextRemainder(rows, { checks: [], contexts: ["build-test"] }), []);
  assert.deepEqual(requiredContextRemainder(rows, { ...checks("lint"), contexts: ["build-test"] }), [
    "required context lint has no row in the preflight checkpoint",
    "preflight checkpoint has a row for build-test, which the base branch does not require",
  ]);
});

test("a base branch that lists no required checks stops, whatever the rows are", () => {
  const rows = [row("build-test", "present")];

  for (const protection of [{}, { checks: [], contexts: [] }, { message: "Branch not protected" }, null, [], "x"]) {
    assert.deepEqual(requiredContextRemainder(rows, protection), [NONE_REQUIRED], JSON.stringify(protection));
  }
});

test("a required context with an unusable name is not a required context", () => {
  const protection = {
    checks: [{ context: "" }, { context: 7 }, null, { integration: "none" }, { context: "build-test" }],
  };

  assert.deepEqual(requiredContextRemainder([row("build-test", "present")], protection), []);
});

test("rows that are not objects with a context name are left to the malformed-row line", () => {
  const rows = [row("build-test", "present"), null, "build-test", { state: "present" }, { context: "" }];

  assert.deepEqual(requiredContextRemainder(rows, checks("build-test")), []);
});

test("a row with no state still counts as a row for its context", () => {
  const { state: _state, ...noState } = row("build-test", "present");

  assert.deepEqual(requiredContextRemainder([noState], checks("build-test")), []);
});

test("an empty row list leaves every required context with no row", () => {
  assert.deepEqual(requiredContextRemainder([], checks("build-test")), [
    "required context build-test has no row in the preflight checkpoint",
  ]);
});

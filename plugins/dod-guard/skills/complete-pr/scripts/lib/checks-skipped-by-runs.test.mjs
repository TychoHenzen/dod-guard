import assert from "node:assert/strict";
import test from "node:test";
import { checksSkippedByRuns } from "./checks-skipped-by-runs.mjs";
import { actionsCheckRun, headShaField } from "./github-client.test-support.mjs";

const HEAD = "head-1";
const HAND_RUNS = new Set(["2"]);
const skippedCheck = { bucket: "pass", name: "quality-guard", state: "SKIPPED" };
const passedCheck = { bucket: "pass", name: "build-test", state: "SUCCESS" };

function skip(runId, overrides = {}) {
  return actionsCheckRun(runId, { conclusion: "skipped", name: "quality-guard", ...overrides });
}

function skippedBy(checks, checkRuns, runIds = HAND_RUNS) {
  return checksSkippedByRuns(checks, { checkRuns, headSha: HEAD, runIds });
}

test("names a passing skip whose every skip came from the given runs", () => {
  assert.deepEqual(skippedBy([passedCheck, skippedCheck], [skip(2)]), ["quality-guard"]);
  assert.deepEqual(skippedBy([skippedCheck], [skip(2, { id: 1 }), skip(2, { id: 2 })]), ["quality-guard"]);
});

test("names nothing for a check that passed, failed or is pending", () => {
  const checks = [
    passedCheck,
    { bucket: "fail", name: "quality-guard", state: "FAILURE" },
    { bucket: "pending", name: "static-analysis", state: "IN_PROGRESS" },
  ];

  assert.deepEqual(skippedBy(checks, [skip(2)]), []);
});

test("names nothing when a run outside the given runs skipped the check as well", () => {
  assert.deepEqual(skippedBy([skippedCheck], [skip(1), skip(2)]), []);
});

test("names nothing for a skip with no GitHub Actions run behind it", () => {
  const otherApp = skip(2, { app: { id: 7, slug: "other-app" } });
  // biome-ignore lint/style/useNamingConvention: object keys mirror the GitHub REST field names.
  const noLink = skip(2, { details_url: "https://example.test/run/2" });

  assert.deepEqual(skippedBy([skippedCheck], [otherApp]), []);
  assert.deepEqual(skippedBy([skippedCheck], [noLink]), []);
});

test("ignores a skip on another head and a check with no skip on this head", () => {
  assert.deepEqual(skippedBy([skippedCheck], [skip(2, { [headShaField]: "old-head" })]), []);
  assert.deepEqual(skippedBy([skippedCheck], []), []);
});

test("names nothing when no run is given", () => {
  assert.deepEqual(skippedBy([skippedCheck], [skip(2)], new Set()), []);
});

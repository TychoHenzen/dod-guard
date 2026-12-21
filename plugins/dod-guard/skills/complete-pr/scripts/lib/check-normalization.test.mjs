import assert from "node:assert/strict";
import test from "node:test";
import { normalizeCheckRun } from "./check-states.mjs";
import { headShaField } from "./github-client.test-support.mjs";
import { settle } from "./harness/check-normalization-support.mjs";

test("normalizes workflow run status with the same exact-head check rules", () => {
  const queuedRun = {
    conclusion: null,
    [headShaField]: "head-1",
    name: "ci.yml",
    status: "queued",
  };
  const failedRun = {
    conclusion: "failure",
    [headShaField]: "head-1",
    name: "ci.yml",
    status: "completed",
  };
  const staleRun = {
    conclusion: "success",
    [headShaField]: "old-head",
    name: "ci.yml",
    status: "completed",
  };
  assert.deepEqual(normalizeCheckRun(queuedRun, "head-1"), { bucket: "pending", name: "ci.yml", state: "QUEUED" });
  assert.deepEqual(normalizeCheckRun(failedRun, "head-1"), { bucket: "fail", name: "ci.yml", state: "FAILURE" });
  assert.deepEqual(normalizeCheckRun(staleRun, "head-1"), { bucket: "unknown", name: "ci.yml", state: "STALE_HEAD" });
});

test("normalizes exact-head provider checks and GitHub's passing conclusions", () => {
  assert.deepEqual(
    settle(
      {
        checks: [
          { context: "success", app_id: 15_368 },
          { context: "neutral", app_id: 15_368 },
          { context: "skipped", app_id: 15_368 },
        ],
      },
      [
        { app: { id: 15_368 }, conclusion: "success", head_sha: "head-1", name: "success", status: "completed" },
        { app: { id: 15_368 }, conclusion: "neutral", head_sha: "head-1", name: "neutral", status: "completed" },
        { app: { id: 15_368 }, conclusion: "skipped", head_sha: "head-1", name: "skipped", status: "completed" },
      ],
      [],
    ),
    [
      { bucket: "pass", name: "success", state: "SUCCESS" },
      { bucket: "pass", name: "neutral", state: "NEUTRAL" },
      { bucket: "pass", name: "skipped", state: "SKIPPED" },
    ],
  );
});

test("fails closed for wrong providers, stale heads, and failed statuses", () => {
  const protection = { checks: [{ context: "build-test", app_id: 15_368 }] };
  assert.deepEqual(
    settle(
      protection,
      [{ app: { id: 57_789 }, conclusion: "success", head_sha: "head-1", name: "build-test", status: "completed" }],
      [],
    ),
    [{ bucket: "unknown", name: "build-test", state: "PROVIDER_MISMATCH" }],
  );
  assert.deepEqual(
    settle(
      protection,
      [{ app: { id: 15_368 }, conclusion: "success", head_sha: "old-head", name: "build-test", status: "completed" }],
      [],
    ),
    [{ bucket: "unknown", name: "build-test", state: "STALE_HEAD" }],
  );
  assert.deepEqual(
    settle({ contexts: ["build-test"] }, [], [{ context: "build-test", sha: "head-1", state: "failure" }]),
    [{ bucket: "fail", name: "build-test", state: "FAILURE" }],
  );
});

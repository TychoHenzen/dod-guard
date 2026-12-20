import assert from "node:assert/strict";
import test from "node:test";
import { protectedRun, settle } from "./harness/check-normalization-support.mjs";

test("keeps provider, stale-head, and status verdicts ahead of the newest-run rule", () => {
  const expectedApp = { checks: [{ context: "build-test", app_id: 15_368 }] };
  assert.deepEqual(
    settle(expectedApp, [protectedRun(101, "success"), protectedRun(102, "success", { appId: 57_789 })]),
    [{ bucket: "unknown", name: "build-test", state: "PROVIDER_CONFLICT" }],
  );
  assert.deepEqual(
    settle(expectedApp, [
      protectedRun(101, "success", { appId: 57_789 }),
      protectedRun(102, "success", { appId: 57_789 }),
    ]),
    [{ bucket: "unknown", name: "build-test", state: "PROVIDER_MISMATCH" }],
  );
  assert.deepEqual(
    settle(expectedApp, [
      { ...protectedRun(101, "success"), head_sha: "old-head" },
      { ...protectedRun(102, "success"), head_sha: "old-head" },
    ]),
    [{ bucket: "unknown", name: "build-test", state: "STALE_HEAD" }],
  );
  const anyApp = { checks: [{ context: "build-test", app_id: -1 }] };
  assert.deepEqual(settle(anyApp, [protectedRun(101, "failure"), protectedRun(102, "success")]), [
    { bucket: "pass", name: "build-test", state: "SUCCESS" },
  ]);
  assert.deepEqual(settle(anyApp, [protectedRun(101, "success"), protectedRun(102, "success", { appId: 57_789 })]), [
    { bucket: "unknown", name: "build-test", state: "PROVIDER_CONFLICT" },
  ]);
  const contextsOnly = { contexts: ["build-test"] };
  assert.deepEqual(
    settle(contextsOnly, [
      { id: 101, conclusion: "success", head_sha: "head-1", name: "build-test", status: "completed" },
      { id: 102, conclusion: "success", head_sha: "head-1", name: "build-test", status: "completed" },
    ]),
    [{ bucket: "unknown", name: "build-test", state: "PROVIDER_CONFLICT" }],
  );
  assert.deepEqual(
    settle(
      contextsOnly,
      [protectedRun(101, "success"), protectedRun(102, "success")],
      [{ context: "build-test", sha: "head-1", state: "success" }],
    ),
    [{ bucket: "unknown", name: "build-test", state: "DUPLICATE" }],
  );
  assert.deepEqual(
    settle(
      contextsOnly,
      [],
      [
        { context: "build-test", sha: "head-1", state: "success" },
        { context: "build-test", sha: "head-1", state: "success" },
      ],
    ),
    [{ bucket: "unknown", name: "build-test", state: "DUPLICATE" }],
  );
});

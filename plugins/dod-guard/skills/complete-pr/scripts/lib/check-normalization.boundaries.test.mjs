import assert from "node:assert/strict";
import test from "node:test";
import { settle } from "./harness/check-normalization-support.mjs";

test("covers missing, pending, provider-conflict, duplicate-source, and terminal boundaries", () => {
  const protectedCheck = { checks: [{ context: "build-test", app_id: 15_368 }] };
  assert.deepEqual(settle(protectedCheck, [], []), [{ bucket: "unknown", name: "build-test", state: "MISSING" }]);
  assert.deepEqual(
    settle(
      protectedCheck,
      [{ app: { id: 15_368 }, head_sha: "head-1", name: "build-test", status: "in_progress" }],
      [],
    ),
    [{ bucket: "pending", name: "build-test", state: "IN_PROGRESS" }],
  );
  assert.deepEqual(
    settle(
      protectedCheck,
      [
        { app: { id: 15_368 }, conclusion: "success", head_sha: "head-1", name: "build-test", status: "completed" },
        { app: { id: 57_789 }, conclusion: "success", head_sha: "head-1", name: "build-test", status: "completed" },
      ],
      [],
    ),
    [{ bucket: "unknown", name: "build-test", state: "PROVIDER_CONFLICT" }],
  );
  assert.deepEqual(
    settle(
      { contexts: ["build-test"] },
      [{ conclusion: "success", head_sha: "head-1", name: "build-test", status: "completed" }],
      [{ context: "build-test", sha: "head-1", state: "success" }],
    ),
    [{ bucket: "unknown", name: "build-test", state: "DUPLICATE" }],
  );
  assert.deepEqual(
    settle(
      { checks: [{ context: "build-test", app_id: -1 }] },
      [{ app: { id: 57_789 }, conclusion: "success", head_sha: "head-1", name: "build-test", status: "completed" }],
      [],
    ),
    [{ bucket: "pass", name: "build-test", state: "SUCCESS" }],
  );

  const terminalCases = [
    ["cancelled", "fail"],
    ["timed_out", "fail"],
    ["action_required", "fail"],
    ["stale", "fail"],
    ["startup_failure", "fail"],
    ["something_new", "unknown"],
  ];
  for (const [conclusion, bucket] of terminalCases) {
    assert.equal(
      settle(
        protectedCheck,
        [{ app: { id: 15_368 }, conclusion, head_sha: "head-1", name: "build-test", status: "completed" }],
        [],
      )[0].bucket,
      bucket,
    );
  }
});

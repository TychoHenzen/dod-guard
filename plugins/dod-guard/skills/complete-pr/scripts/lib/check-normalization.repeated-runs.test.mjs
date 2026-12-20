import assert from "node:assert/strict";
import test from "node:test";
import { protectedRun, settle } from "./harness/check-normalization-support.mjs";

// Check-run ids in the order GitHub created the runs.
const OLDER_ID = 101;
const NEWER_ID = 102;
const NEWEST_ID = 103;

test("settles repeated exact-head runs of one required check by the newest check-run id", () => {
  const expectedApp = { checks: [{ context: "build-test", app_id: 15_368 }] };
  assert.deepEqual(settle(expectedApp, [protectedRun(101, "success"), protectedRun(102, "success")]), [
    { bucket: "pass", name: "build-test", state: "SUCCESS" },
  ]);
  assert.deepEqual(settle(expectedApp, [protectedRun(101, "failure"), protectedRun(102, "success")]), [
    { bucket: "pass", name: "build-test", state: "SUCCESS" },
  ]);
  assert.deepEqual(settle(expectedApp, [protectedRun(101, "success"), protectedRun(102, "failure")]), [
    { bucket: "fail", name: "build-test", state: "FAILURE" },
  ]);
  assert.deepEqual(
    settle(expectedApp, [protectedRun(101, "success"), protectedRun(102, null, { status: "in_progress" })]),
    [{ bucket: "pending", name: "build-test", state: "IN_PROGRESS" }],
  );
  assert.deepEqual(settle(expectedApp, [protectedRun(202, "success"), protectedRun(201, "failure")]), [
    { bucket: "pass", name: "build-test", state: "SUCCESS" },
  ]);
  assert.deepEqual(
    settle(expectedApp, [protectedRun(101, "success"), protectedRun(102, "success"), protectedRun(103, "cancelled")]),
    [{ bucket: "fail", name: "build-test", state: "CANCELLED" }],
  );
});

test("lets a skipped or neutral run decide a check only when every run of it was skipped or neutral", () => {
  // biome-ignore lint/style/useNamingConvention: object keys mirror the GitHub REST field names.
  const expectedApp = { checks: [{ context: "build-test", app_id: 15_368 }] };
  const running = protectedRun(OLDER_ID, null, { status: "in_progress" });
  const cases = [
    [[protectedRun(OLDER_ID, "failure"), protectedRun(NEWER_ID, "skipped")], "fail", "FAILURE"],
    [[running, protectedRun(NEWER_ID, "skipped")], "pending", "IN_PROGRESS"],
    [[protectedRun(OLDER_ID, "success"), protectedRun(NEWER_ID, "skipped")], "pass", "SUCCESS"],
    [
      [protectedRun(OLDER_ID, "success"), protectedRun(NEWER_ID, "failure"), protectedRun(NEWEST_ID, "skipped")],
      "fail",
      "FAILURE",
    ],
    [[protectedRun(undefined, "failure"), protectedRun(undefined, "skipped")], "fail", "FAILURE"],
    [[protectedRun(OLDER_ID, "skipped"), protectedRun(NEWER_ID, "skipped")], "pass", "SKIPPED"],
    [[protectedRun(OLDER_ID, "failure"), protectedRun(NEWER_ID, "neutral")], "fail", "FAILURE"],
    [[running, protectedRun(NEWER_ID, "neutral")], "pending", "IN_PROGRESS"],
    [[protectedRun(OLDER_ID, "success"), protectedRun(NEWER_ID, "neutral")], "pass", "SUCCESS"],
    [
      [protectedRun(OLDER_ID, "failure"), protectedRun(NEWER_ID, "skipped"), protectedRun(NEWEST_ID, "neutral")],
      "fail",
      "FAILURE",
    ],
    [[protectedRun(OLDER_ID, "neutral"), protectedRun(NEWER_ID, "neutral")], "pass", "NEUTRAL"],
  ];

  for (const [checkRuns, bucket, state] of cases) {
    assert.deepEqual(settle(expectedApp, checkRuns), [{ bucket, name: "build-test", state }]);
  }
});

test("settles unordered repeated runs only when they agree", () => {
  const expectedApp = { checks: [{ context: "build-test", app_id: 15_368 }] };
  assert.deepEqual(settle(expectedApp, [protectedRun(undefined, "success"), protectedRun(undefined, "success")]), [
    { bucket: "pass", name: "build-test", state: "SUCCESS" },
  ]);
  assert.deepEqual(settle(expectedApp, [protectedRun(101, "success"), protectedRun(undefined, "failure")]), [
    { bucket: "unknown", name: "build-test", state: "DUPLICATE" },
  ]);
  assert.deepEqual(settle(expectedApp, [protectedRun(101, "success"), protectedRun(101, "failure")]), [
    { bucket: "unknown", name: "build-test", state: "DUPLICATE" },
  ]);
});

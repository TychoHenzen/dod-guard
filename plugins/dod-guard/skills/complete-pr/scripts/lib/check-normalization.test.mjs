// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { normalizeCheckRun, normalizeRequiredChecks } from "./check-normalization.mjs";
import { GitHubClient } from "./github-client.mjs";
import { headShaField } from "./github-client.test-support.mjs";

// Check-run ids in the order GitHub created the runs.
const OLDER_ID = 101;
const NEWER_ID = 102;
const NEWEST_ID = 103;

function protectedRun(id, conclusion, { status = "completed", appId = 15_368 } = {}) {
  const run = { app: { id: appId }, conclusion, head_sha: "head-1", name: "build-test", status };
  return id === undefined ? run : { id, ...run };
}

// Normalizes the requirement against the evidence read for head-1.
function settle(protection, checkRuns, statuses = []) {
  return normalizeRequiredChecks(protection, { checkRuns, statuses, headSha: "head-1" });
}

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

test("lets a skipped run decide a check only when every run of it was skipped", () => {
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

// Answers the three REST required-check reads for head-1 by endpoint and fails any other command,
// so an unexpected read stops at the call that made it.
function restRunner(calls, { protection, checkRuns, statuses }) {
  const responses = new Map([
    ["repos/owner/repo/branches/master/protection/required_status_checks", protection],
    ["repos/owner/repo/commits/head-1/check-runs?per_page=100", checkRuns],
    ["repos/owner/repo/commits/head-1/status?per_page=100", statuses],
  ]);
  return (args) => {
    calls.push(args);
    const endpoint = args.find((value) => typeof value === "string" && value.startsWith("repos/"));
    if (!responses.has(endpoint)) {
      throw new Error(`Unexpected command: ${args.join(" ")}`);
    }
    return { stderr: "", status: 0, stdout: JSON.stringify(responses.get(endpoint)) };
  };
}

test("reads protected exact-head checks through REST only", () => {
  const calls = [];
  const checkRun = {
    app: { id: 15_368 },
    conclusion: "success",
    head_sha: "head-1",
    name: "build-test",
    status: "completed",
  };
  const commandRunner = restRunner(calls, {
    protection: { checks: [{ app_id: 15_368, context: "build-test" }] },
    checkRuns: { check_runs: [checkRun] },
    statuses: { statuses: [] },
  });

  const checks = new GitHubClient("owner/repo", 24, commandRunner).getRequiredChecks({
    baseBranch: "master",
    headSha: "head-1",
  });

  assert.deepEqual(checks, [{ bucket: "pass", name: "build-test", state: "SUCCESS" }]);
  assert.deepEqual(
    calls.map((args) => args[0]),
    ["api", "api", "api"],
  );
  const checkRunsCall = calls.find((args) => args.some((arg) => arg.includes("check-runs")));
  const statusesCall = calls.find((args) => args.some((arg) => arg.endsWith("/status?per_page=100")));
  assert.ok(checkRunsCall);
  assert.ok(statusesCall);
  assert.ok(checkRunsCall.includes("--paginate"));
  assert.ok(checkRunsCall.some((arg) => /commits\/head-1\/check-runs\?per_page=100$/.test(arg)));
  assert.ok(statusesCall.some((arg) => /commits\/head-1\/status\?per_page=100$/.test(arg)));
});

test("uses the combined-status envelope SHA for status-only requirements", () => {
  const commandRunner = restRunner([], {
    protection: { contexts: ["build-test"] },
    checkRuns: { check_runs: [] },
    statuses: { sha: "head-1", statuses: [{ context: "build-test", state: "success" }] },
  });

  const checks = new GitHubClient("owner/repo", 24, commandRunner).getRequiredChecks({
    baseBranch: "master",
    headSha: "head-1",
  });

  assert.deepEqual(checks, [{ bucket: "pass", name: "build-test", state: "SUCCESS" }]);
});

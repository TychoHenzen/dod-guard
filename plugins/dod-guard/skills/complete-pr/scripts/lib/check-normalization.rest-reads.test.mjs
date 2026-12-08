// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { GitHubClient } from "./github-client.mjs";

const CHECK_RUNS_READ = /commits\/head-1\/check-runs\?per_page=100$/;
const STATUSES_READ = /commits\/head-1\/status\?per_page=100$/;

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
    // biome-ignore lint/style/useNamingConvention: object keys mirror the GitHub REST field names.
    head_sha: "head-1",
    name: "build-test",
    status: "completed",
  };
  const commandRunner = restRunner(calls, {
    // biome-ignore lint/style/useNamingConvention: object keys mirror the GitHub REST field names.
    protection: { checks: [{ app_id: 15_368, context: "build-test" }] },
    // biome-ignore lint/style/useNamingConvention: object keys mirror the GitHub REST field names.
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
  assert.ok(checkRunsCall.some((arg) => CHECK_RUNS_READ.test(arg)));
  assert.ok(statusesCall.some((arg) => STATUSES_READ.test(arg)));
});

test("uses the combined-status envelope SHA for status-only requirements", () => {
  const commandRunner = restRunner([], {
    protection: { contexts: ["build-test"] },
    // biome-ignore lint/style/useNamingConvention: object keys mirror the GitHub REST field names.
    checkRuns: { check_runs: [] },
    statuses: { sha: "head-1", statuses: [{ context: "build-test", state: "success" }] },
  });

  const checks = new GitHubClient("owner/repo", 24, commandRunner).getRequiredChecks({
    baseBranch: "master",
    headSha: "head-1",
  });

  assert.deepEqual(checks, [{ bucket: "pass", name: "build-test", state: "SUCCESS" }]);
});

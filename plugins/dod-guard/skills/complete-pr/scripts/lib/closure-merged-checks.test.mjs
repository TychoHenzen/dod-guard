import assert from "node:assert/strict";
import test from "node:test";
import { planClosures } from "./closure-plan.mjs";
import { DELIVERIES } from "./harness/closure-deliveries.mjs";
import { holdOf } from "./harness/closure-reads.mjs";
import { recordedSnapshot } from "./harness/closure-snapshots.mjs";
import { readMergedRequiredChecks, readRequiredChecks } from "./required-checks.mjs";

// PBI #948 AC-1: a merged pull request shaped like PR #857 (four checks passed, quality-guard never
// ran) goes from the merged reader through the shared queue classifier without an incomplete-checks reason.

const HEAD = "head-857";
const BASE = "base-857";
const REQUIRED = ["build-test", "plugin-config", "static-analysis", "package-integrity", "quality-guard"];
const INCOMPLETE = "required checks are incomplete or failed";
const EMPTY = "required checks missing or empty";

function run(name, head = HEAD) {
  return { app: { id: 15_368 }, conclusion: "success", head_sha: head, name, status: "completed" };
}

// A runner whose protection requires every name in REQUIRED, whose head holds runs for `ran` only, and
// whose base branch history holds one commit with runs for `earlier`.
function runnerWithRuns(ran, earlier = []) {
  return (args) => {
    const endpoint = args.find((value) => typeof value === "string" && value.startsWith("repos/"));
    if (endpoint.includes("required_status_checks")) {
      const checks = REQUIRED.map((context) => ({ app_id: 15_368, context }));
      return { stderr: "", status: 0, stdout: JSON.stringify({ checks }) };
    }
    if (endpoint.includes("/commits?sha=")) {
      return { stderr: "", status: 0, stdout: JSON.stringify([{ sha: BASE }]) };
    }
    if (endpoint.includes("/check-runs?")) {
      const checkRuns = endpoint.includes(`/${BASE}/`)
        ? earlier.map((name) => run(name, BASE))
        : ran.map((name) => run(name));
      return { stderr: "", status: 0, stdout: JSON.stringify({ check_runs: checkRuns }) };
    }
    return { stderr: "", status: 0, stdout: JSON.stringify({ statuses: [] }) };
  };
}

function reasonsFor(read, ran, earlier = []) {
  const requiredChecks = read(
    "owner/repo",
    { baseBranch: "master", baseSha: BASE, headSha: HEAD },
    runnerWithRuns(ran, earlier),
  );
  const snapshot = recordedSnapshot({ roots: [840] });
  snapshot.pullRequests.find(({ number }) => number === DELIVERIES[840].pull).requiredChecks = requiredChecks;
  const plan = planClosures(snapshot);
  return { plan, reasons: holdOf(plan, 777)?.reasons ?? [] };
}

test("a PR #857 shaped merged pull request is verified, not held for the never-run quality-guard", () => {
  const { plan, reasons } = reasonsFor(readMergedRequiredChecks, REQUIRED.slice(0, 4));
  assert.deepEqual(reasons, []);
  assert.equal(plan.deliveries[0].status, "verified");
});

test("the live reader on the same head still holds the delivery as incomplete", () => {
  const { reasons } = reasonsFor(readRequiredChecks, REQUIRED.slice(0, 4));
  assert.ok(
    reasons.some((reason) => reason.endsWith(INCOMPLETE)),
    JSON.stringify(reasons),
  );
});

test("a merged pull request that predates every required check is verified, not held as missing or empty", () => {
  const { plan, reasons } = reasonsFor(readMergedRequiredChecks, []);
  assert.deepEqual(reasons, []);
  assert.equal(plan.deliveries[0].status, "verified");
});

test("a merged pull request whose head lacks a check that had already run is still held", () => {
  const { reasons } = reasonsFor(readMergedRequiredChecks, [], [REQUIRED[0]]);
  assert.ok(
    reasons.some((reason) => reason.endsWith(INCOMPLETE)),
    JSON.stringify(reasons),
  );
});

test("an empty list from a base branch with no required checks is still held as missing or empty", () => {
  const snapshot = recordedSnapshot({ roots: [840] });
  snapshot.pullRequests.find(({ number }) => number === DELIVERIES[840].pull).requiredChecks = [];
  const reasons = holdOf(planClosures(snapshot), 777)?.reasons ?? [];
  assert.ok(
    reasons.some((reason) => reason.endsWith(EMPTY)),
    JSON.stringify(reasons),
  );
});

// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { dispatchCiWorkflow, readCiWorkflowRuns, readHasCiCheckRuns } from "./ci-workflow.mjs";
import {
  actionsCheckRun,
  checkRunsRunner,
  ciWorkflowPath,
  codeqlWorkflowPath,
  headCheckRunsEndpoint,
  workflowRun,
} from "./github-client.test-support.mjs";

const workflowRunsField = "workflow_runs";
const workflowRunsPattern = /workflow_runs/;
const CI_RUN = 7;
const CODEQL_RUN = 8;
const UNLINKED_RUN = 9;

test("lists ci.yml workflow runs for the trusted head SHA", () => {
  const calls = [];
  const run = workflowRun("head-1");
  const runner = (args) => {
    calls.push(args);
    return {
      status: 0,
      stderr: "",
      stdout: JSON.stringify({ [workflowRunsField]: [run] }),
    };
  };

  assert.deepEqual(readCiWorkflowRuns("owner/repo", "head-1", runner), [run]);
  assert.deepEqual(calls, [
    ["api", "--paginate", "--slurp", "repos/owner/repo/actions/workflows/ci.yml/runs?head_sha=head-1&per_page=100"],
  ]);
});

test("rejects malformed ci.yml workflow responses", () => {
  for (const response of [{}, []]) {
    const runner = () => ({
      status: 0,
      stderr: "",
      stdout: JSON.stringify(response),
    });

    assert.throws(() => readCiWorkflowRuns("owner/repo", "head-1", runner), {
      code: "github_response_shape",
      name: "CompletionError",
      message: workflowRunsPattern,
    });
  }
});

test("dispatches ci.yml through workflow_dispatch at the checked branch", () => {
  const calls = [];
  const runner = (args) => {
    calls.push(args);
    return { status: 0, stderr: "", stdout: "" };
  };

  dispatchCiWorkflow("owner/repo", "codex/24-complete-pr", runner);

  assert.deepEqual(calls, [
    [
      "api",
      "--method",
      "POST",
      "repos/owner/repo/actions/workflows/ci.yml/dispatches",
      "-f",
      "ref=codex/24-complete-pr",
    ],
  ]);
});

test("finds a ci.yml check run on the head by reading each linked run once", () => {
  const calls = [];
  const runner = checkRunsRunner(
    {
      checkRuns: [actionsCheckRun(CODEQL_RUN), actionsCheckRun(CI_RUN), actionsCheckRun(CI_RUN)],
      runPaths: { [CI_RUN]: `${ciWorkflowPath}@refs/heads/codex/24-complete-pr`, [CODEQL_RUN]: codeqlWorkflowPath },
    },
    calls,
  );

  assert.equal(readHasCiCheckRuns("owner/repo", "head-1", runner), true);
  assert.deepEqual(calls, [
    headCheckRunsEndpoint,
    "repos/owner/repo/actions/runs/8",
    "repos/owner/repo/actions/runs/7",
  ]);
});

test("counts no ci.yml check run for other workflows, other apps, or a head with no check run", () => {
  const calls = [];
  const otherApp = actionsCheckRun(UNLINKED_RUN, { app: { slug: "gitguardian" } });
  // biome-ignore lint/style/useNamingConvention: object keys mirror the GitHub REST field names.
  const noRunLink = actionsCheckRun(UNLINKED_RUN, { details_url: "https://github.com/owner/repo/runs/5" });
  const runner = checkRunsRunner(
    { checkRuns: [otherApp, noRunLink, actionsCheckRun(CODEQL_RUN)], runPaths: { [CODEQL_RUN]: codeqlWorkflowPath } },
    calls,
  );

  assert.equal(readHasCiCheckRuns("owner/repo", "head-1", runner), false);
  assert.deepEqual(calls, [headCheckRunsEndpoint, "repos/owner/repo/actions/runs/8"]);
  assert.equal(readHasCiCheckRuns("owner/repo", "head-1", checkRunsRunner({ checkRuns: [] })), false);
});

test("fails closed when a linked run comes back without its workflow path", () => {
  const runner = checkRunsRunner({ checkRuns: [actionsCheckRun(CI_RUN)], runPaths: { [CI_RUN]: null } });

  assert.throws(() => readHasCiCheckRuns("owner/repo", "head-1", runner), { code: "github_response_shape" });
});

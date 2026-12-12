import assert from "node:assert/strict";
import test from "node:test";
import { readHasCiCheckRuns } from "./ci-workflow.mjs";
import {
  actionsCheckRun,
  checkRunsRunner,
  ciWorkflowPath,
  codeqlWorkflowPath,
  headCheckRunsEndpoint,
} from "./github-client.test-support.mjs";

const CI_RUN = 7;
const CODEQL_RUN = 8;
const UNLINKED_RUN = 9;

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

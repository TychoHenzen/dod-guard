// Fixtures shared by the GitHub resource tests.
import { GitHubClient } from "./github-client.mjs";

const RUN_BY_ID_ENDPOINT = /^repos\/owner\/repo\/actions\/runs\/(\d+)$/u;

export const headShaField = "head_sha";
export const headCheckRunsEndpoint = "repos/owner/repo/commits/head-1/check-runs?per_page=100";
export const ciWorkflowPath = ".github/workflows/ci.yml";
export const codeqlWorkflowPath = ".github/workflows/codeql.yml";

export function okResponse(stdout) {
  return { stderr: "", status: 0, stdout };
}

export function workflowRun(headSha, overrides = {}) {
  return {
    conclusion: "success",
    // biome-ignore lint/style/useNamingConvention: object keys mirror the GitHub REST field names.
    created_at: "2026-01-01T00:00:00Z",
    event: "push",
    id: 1,
    [headShaField]: headSha,
    name: "CI",
    path: ".github/workflows/ci.yml@refs/heads/codex/24-complete-pr",
    status: "completed",
    ...overrides,
  };
}

// The check run of one GitHub Actions job on head-1, linked to the workflow run it belongs to.
export function actionsCheckRun(runId, overrides = {}) {
  return {
    app: { id: 15_368, slug: "github-actions" },
    conclusion: "success",
    // biome-ignore lint/style/useNamingConvention: object keys mirror the GitHub REST field names.
    details_url: `https://github.com/owner/repo/actions/runs/${runId}/job/1`,
    [headShaField]: "head-1",
    name: "build-test",
    status: "completed",
    ...overrides,
  };
}

// Answers head-1's check runs and each workflow run read by id, and fails any other command.
export function checkRunsRunner({ checkRuns, runPaths = {} }, calls = []) {
  return (args) => {
    const endpoint = args.at(-1);
    calls.push(endpoint);
    if (endpoint === headCheckRunsEndpoint) {
      // biome-ignore lint/style/useNamingConvention: object keys mirror the GitHub REST field names.
      return okResponse(JSON.stringify({ check_runs: checkRuns }));
    }
    const runId = RUN_BY_ID_ENDPOINT.exec(endpoint)?.[1];
    if (runId in runPaths) {
      return okResponse(JSON.stringify({ path: runPaths[runId] }));
    }
    throw new Error(`Unexpected command: ${args.join(" ")}`);
  };
}

// The real REST ci.yml check-run reader over checkRunsRunner, for FixtureClient's ciCheckRunsReader option.
export function ciCheckRunsReader(responses) {
  const client = new GitHubClient("owner/repo", 24, checkRunsRunner(responses));
  return (headSha) => client.hasCiCheckRuns(headSha);
}

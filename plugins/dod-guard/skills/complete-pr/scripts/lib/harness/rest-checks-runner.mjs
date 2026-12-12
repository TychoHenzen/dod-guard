// A command runner that answers the REST required-check reads for head-1.
import { protectionEndpoint } from "../complete-pr.test-support.mjs";
import { okResponse } from "../github-client.test-support.mjs";

const CHECK_RUNS_ENDPOINT = "repos/owner/repo/commits/head-1/check-runs?per_page=100";
const STATUS_ENDPOINT = "repos/owner/repo/commits/head-1/status?per_page=100";

function checkRunsResponse(checkRuns) {
  // biome-ignore lint/style/useNamingConvention: object keys mirror the GitHub REST field names.
  return okResponse(JSON.stringify({ check_runs: checkRuns }));
}

function emptyStatusResponse() {
  return okResponse(JSON.stringify({ sha: "head-1", statuses: [] }));
}

// Answers the protection, check-run and status reads and fails any other command, including gh pr checks.
function restChecksRunner({ protection, checkRuns = [] }) {
  return (args) => {
    const endpoint = args.find((value) => typeof value === "string" && value.startsWith("repos/"));
    if (endpoint === protectionEndpoint) {
      return protection;
    }
    if (endpoint === CHECK_RUNS_ENDPOINT) {
      return checkRunsResponse(checkRuns);
    }
    if (endpoint === STATUS_ENDPOINT) {
      return emptyStatusResponse();
    }
    throw new Error(`Unexpected command: ${args.join(" ")}`);
  };
}

export { restChecksRunner };

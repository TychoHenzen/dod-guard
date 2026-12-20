// The required-checks test files share these runner and response builders.
function createRestChecksRunner({
  checkRunResponses,
  protection = { checks: [{ app_id: 15_368, context: "build-test" }] },
  statusResponse = { statuses: [] },
  history = [],
}) {
  const calls = [];
  const responses = [...checkRunResponses];
  const reply = (value) => ({ stderr: "", status: 0, stdout: JSON.stringify(value) });
  const routes = [
    ["required_status_checks", () => reply(protection)],
    ["/commits?sha=", () => reply(history)],
    ["/check-runs?", () => responses.shift()],
    ["/status?", () => reply(statusResponse)],
  ];
  const runner = (args) => {
    calls.push(args);
    const endpoint = args.find((value) => typeof value === "string" && value.startsWith("repos/"));
    const route = routes.find(([part]) => endpoint?.includes(part));
    if (!route) {
      throw new Error(`Unexpected command: ${args.join(" ")}`);
    }
    return route[1]();
  };
  return { calls, runner };
}

function checkRunsResponse(runs) {
  return {
    stderr: "",
    status: 0,
    stdout: JSON.stringify({ check_runs: runs }),
  };
}

function exactHeadPullRequest() {
  return { baseBranch: "master", baseSha: "base-1", headSha: "head-1" };
}

export { checkRunsResponse, createRestChecksRunner, exactHeadPullRequest };

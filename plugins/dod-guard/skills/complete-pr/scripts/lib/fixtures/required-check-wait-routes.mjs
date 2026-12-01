// The REST answers of the required-check wait's fake GitHub, one route per
// endpoint the wait reads. world is the state required-check-wait-world.mjs
// keeps for one commit.

const HEAD = "a".repeat(40);
const APP_ID = 15_368;
const REQUIRED = ["build-test", "plugin-config"];
const JOBS_ENDPOINT = /actions\/runs\/(?<runId>\d+)\/jobs/;

function ok(body) {
  return { status: 0, stderr: "", stdout: JSON.stringify(body) };
}

function repositoryResponse() {
  return ok({
    default_branch: "master",
    full_name: "o/r",
    permissions: { push: true },
  });
}

function protectionResponse(world) {
  if (world.protection === null) {
    return { status: 1, stderr: "HTTP 404: Branch not protected", stdout: "" };
  }
  return ok(world.protection);
}

function jobsResponse(world, endpoint) {
  const runId = Number(JOBS_ENDPOINT.exec(endpoint).groups.runId);
  return ok({ jobs: world.jobs[runId] ?? [] });
}

const ROUTES = [
  [/^repos\/o\/r$/, repositoryResponse],
  [/required_status_checks$/, protectionResponse],
  [/\/check-runs\?/, (world) => ok({ check_runs: world.checkRuns })],
  [/\/status\?/, () => ok({ sha: HEAD, statuses: [] })],
  [/\/actions\/runs\/\d+\/jobs\?/, jobsResponse],
  [/\/actions\/runs\?head_sha=/, (world) => ok({ workflow_runs: world.runs })],
];

function requiredProtection() {
  return {
    checks: REQUIRED.map((context) => ({ app_id: APP_ID, context })),
  };
}

// Records each gh call in calls and answers it from world.
function routeRunner(world, calls) {
  return (args) => {
    calls.push(args);
    const endpoint = args.at(-1);
    const route = ROUTES.find(([pattern]) => pattern.test(endpoint));
    if (!route) {
      throw new Error(`Unexpected command: ${args.join(" ")}`);
    }
    return route[1](world, endpoint);
  };
}

export { APP_ID, HEAD, REQUIRED, requiredProtection, routeRunner };

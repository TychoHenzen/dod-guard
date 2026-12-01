// A fake GitHub for the required-check wait. The world holds the check runs,
// the workflow runs and their jobs at one commit; each test changes it between
// polls through the injected sleep, which also moves the clock forward by the
// pause it was asked for.
import { waitForRequiredChecks } from "../required-check-wait.mjs";
import {
  APP_ID,
  HEAD,
  REQUIRED,
  requiredProtection,
  routeRunner,
} from "./required-check-wait-routes.mjs";

export { HEAD } from "./required-check-wait-routes.mjs";

export const OTHER_HEAD = "b".repeat(40);
export const START = Date.parse("2026-11-11T20:30:00Z");
export const MINUTE = 60_000;

export function iso(milliseconds) {
  return new Date(milliseconds).toISOString().replace(".000Z", "Z");
}

export function checkRun(name, status, conclusion = null) {
  const id = REQUIRED.indexOf(name) + 1;
  return { app: { id: APP_ID }, conclusion, head_sha: HEAD, id, name, status };
}

export function passingChecks() {
  return REQUIRED.map((name) => checkRun(name, "completed", "success"));
}

// extra overrides any other REST field of the run, such as head_sha.
export function workflowRun(id, status, { createdAt = START, ...extra } = {}) {
  const created_at = iso(createdAt);
  const run = { conclusion: null, created_at, head_sha: HEAD, id, name: "ci" };
  return { ...run, status, ...extra };
}

export function job(id, status, { conclusion = null, steps = [] } = {}) {
  const stepRecords = steps.map((step) => ({ name: "step", status: step }));
  return { conclusion, id, name: `job-${id}`, status, steps: stepRecords };
}

// steps[n] changes the world after the n-th pause; a pause past the last
// step changes nothing.
export function createWaitWorld(options = {}) {
  const { checkRuns = [], runs = [], jobs = {}, steps = [] } = options;
  const world = { checkRuns, runs, jobs, protection: requiredProtection() };
  const calls = [];
  const pauses = [];
  let clock = START;
  const sleep = (milliseconds) => {
    pauses.push(milliseconds);
    clock += milliseconds;
    steps[pauses.length - 1]?.(world);
    return Promise.resolve();
  };
  const runner = routeRunner(world, calls);
  return { calls, pauses, runner, sleep, now: () => clock, world };
}

export function waitIn(fake, queueLimitMinutes = 30) {
  const request = { repository: "o/r", headSha: HEAD, queueLimitMinutes };
  return waitForRequiredChecks({ ...request, ...fake });
}


// Waits at one fixed commit until every required check there is terminal, or until the wait meets a
// state it can act on or that waiting cannot change. complete-pr's "Wait for required checks" acts on
// each result. `gh pr checks --watch` cannot do this: it follows the pull request's newest commit, never
// returns while a run sits in the queue, and exits at once while no required check run exists yet.
import { readHeadWorkflowRuns } from "./head-workflow-runs.mjs";
import { readRepository } from "./repository.mjs";
import { confirmedGlitch, glitchedJobs, MS_PER_MINUTE, stuckRun } from "./required-check-actions.mjs";
import { neverRunStop, unchangeableStop } from "./required-check-stops.mjs";
import { readRequiredChecks } from "./required-checks.mjs";

const POLL_MS = 30_000;
const TERMINAL_BUCKETS = new Set(["pass", "fail"]);

function isTerminal(check) {
  return TERMINAL_BUCKETS.has(check.bucket);
}

// Returns one result, or `waiting` with the glitched jobs this poll saw for the next poll to confirm.
function judgeObservation(observation, clock, previousGlitches) {
  const stop = unchangeableStop(observation);
  if (stop) {
    return stop;
  }
  if (observation.checks.every(isTerminal)) {
    return { result: "finished", checks: observation.checks };
  }
  const verdict =
    confirmedGlitch(observation, previousGlitches) ?? stuckRun(observation, clock) ?? neverRunStop(observation, clock);
  if (verdict) {
    return verdict;
  }
  return { result: "waiting", glitches: new Set(glitchedJobs(observation.runs).map(({ key }) => key)) };
}

function observe(repository, target, runner) {
  return {
    checks: readRequiredChecks(repository, target, runner),
    runs: readHeadWorkflowRuns(repository, target.headSha, runner),
  };
}

// request is { repository, headSha, queueLimitMinutes, runner, now, sleep }: now and sleep are the
// clock, injected so a test can run a 30-minute wait at once.
async function waitForRequiredChecks(request) {
  const { repository, headSha, runner, now, sleep } = request;
  // ASSUMPTION: the required list is the default branch's, since complete-pr accepts only a pull request
  // based on the default branch.
  const target = { baseBranch: readRepository(repository, runner).defaultBranch, headSha };
  const queueLimitMs = request.queueLimitMinutes * MS_PER_MINUTE;
  const startedAt = now();
  const poll = (glitches) =>
    judgeObservation(observe(repository, target, runner), { now: now(), startedAt, queueLimitMs }, glitches);
  let verdict = poll(new Set());
  while (verdict.result === "waiting") {
    // biome-ignore lint/performance/noAwaitInLoops: Each poll reads the state the previous pause waited for.
    await sleep(POLL_MS);
    verdict = poll(verdict.glitches);
  }
  return { headSha, ...verdict };
}

export { POLL_MS, waitForRequiredChecks };

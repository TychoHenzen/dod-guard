// Judges one read of a commit's check runs for ci-wait.mjs: passed, failed,
// or pending, with one line per check for the caller to print.
const PASSING = new Set(["success", "skipped", "neutral"]);

const NOT_A_RESULT = new Set(["skipped", "neutral"]);

// A run that finished skipped or neutral says nothing about the check, so it
// must not stand in for an earlier failure of the same name.
const isResult = (checkRun) => checkRun.status !== "completed" || !NOT_A_RESULT.has(checkRun.conclusion);

const isNewer = (candidate, held) => !held || candidate.id > held.id;

// A re-run adds a check run with the same name; the highest id is the newest.
// A skipped or neutral run counts only when it is the only kind of run the
// name has, so a later dispatched run that skips the job cannot hide a failure.
function newestPerName(checkRuns) {
  const results = new Map();
  const fallbacks = new Map();
  for (const checkRun of checkRuns) {
    const bucket = isResult(checkRun) ? results : fallbacks;
    if (isNewer(checkRun, bucket.get(checkRun.name))) {
      bucket.set(checkRun.name, checkRun);
    }
  }
  return [...new Map([...fallbacks, ...results]).values()];
}

const isFinished = (checkRun) => checkRun.status === "completed";
const isFailed = (checkRun) => isFinished(checkRun) && !PASSING.has(checkRun.conclusion);
const describe = (checkRun) => `${checkRun.name}: ${isFinished(checkRun) ? checkRun.conclusion : checkRun.status}`;

function stateOf(latest, missing) {
  if (latest.some(isFailed)) {
    return "failed";
  }
  const waiting = latest.length === 0 || missing.length > 0 || !latest.every(isFinished);
  return waiting ? "pending" : "passed";
}

function judge(checkRuns, required = []) {
  const latest = newestPerName(checkRuns);
  const missing = required.filter((name) => !latest.some((c) => c.name === name));
  const lines = [...latest.map(describe), ...missing.map((name) => `${name}: not started`)];
  const failed = latest.filter(isFailed).map((c) => c.name);
  // ASSUMPTION: with no --require and no check run at all, the checks being
  // waited on have no check run either, so a stuck run is looked for too.
  return { state: stateOf(latest, missing), lines, failed, unstarted: latest.length === 0 || missing.length > 0 };
}

export { judge, newestPerName };

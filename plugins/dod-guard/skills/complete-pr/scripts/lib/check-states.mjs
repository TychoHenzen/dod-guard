const PASSING_CHECK_CONCLUSIONS = new Set(["SUCCESS", "NEUTRAL", "SKIPPED"]);
const PENDING_CHECK_STATUSES = new Set(["EXPECTED", "QUEUED", "IN_PROGRESS", "PENDING", "REQUESTED", "WAITING"]);
const FAILED_CHECK_CONCLUSIONS = new Set([
  "ACTION_REQUIRED",
  "CANCELLED",
  "FAILURE",
  "STALE",
  "STARTUP_FAILURE",
  "TIMED_OUT",
]);
const PASSING_STATUS_STATES = new Set(["SUCCESS"]);
const PENDING_STATUS_STATES = new Set(["EXPECTED", "PENDING"]);
const FAILED_STATUS_STATES = new Set(["ERROR", "FAILURE"]);

function normalizeState(value) {
  return value?.toUpperCase() ?? null;
}

function checkRunBucket(run, state) {
  const status = normalizeState(run.status);
  if (status !== "COMPLETED") {
    return PENDING_CHECK_STATUSES.has(status) ? "pending" : "unknown";
  }
  if (PASSING_CHECK_CONCLUSIONS.has(state)) {
    return "pass";
  }
  return FAILED_CHECK_CONCLUSIONS.has(state) ? "fail" : "unknown";
}

function normalizeCheckRun(run, headSha) {
  if (run.head_sha !== headSha) {
    return staleResult(run.name);
  }
  const state = normalizeState(run.conclusion ?? run.status);
  return { bucket: checkRunBucket(run, state), name: run.name, state };
}

function commitStatusBucket(state) {
  if (PASSING_STATUS_STATES.has(state)) {
    return "pass";
  }
  if (PENDING_STATUS_STATES.has(state)) {
    return "pending";
  }
  return FAILED_STATUS_STATES.has(state) ? "fail" : "unknown";
}

function normalizeCommitStatus(status, headSha) {
  if (status.sha !== headSha) {
    return staleResult(status.context);
  }
  const state = normalizeState(status.state);
  return { bucket: commitStatusBucket(state), name: status.context, state };
}

function duplicateResult(name) {
  return { bucket: "unknown", name, state: "DUPLICATE" };
}

function staleResult(name) {
  return { bucket: "unknown", name, state: "STALE_HEAD" };
}

function providerConflictResult(name) {
  return { bucket: "unknown", name, state: "PROVIDER_CONFLICT" };
}

export {
  duplicateResult,
  normalizeCheckRun,
  normalizeCommitStatus,
  normalizeState,
  providerConflictResult,
  staleResult,
};

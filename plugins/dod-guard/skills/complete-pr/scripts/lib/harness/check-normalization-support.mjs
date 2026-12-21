import { normalizeRequiredChecks } from "../check-normalization.mjs";

function protectedRun(id, conclusion, { status = "completed", appId = 15_368 } = {}) {
  const run = { app: { id: appId }, conclusion, head_sha: "head-1", name: "build-test", status };
  return id === undefined ? run : { id, ...run };
}

// Normalizes the requirement against the evidence read for head-1.
function settle(protection, checkRuns, statuses = []) {
  return normalizeRequiredChecks(protection, { checkRuns, statuses, headSha: "head-1" });
}

export { protectedRun, settle };

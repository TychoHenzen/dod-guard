import { providerRuns } from "./check-provider-runs.mjs";
import { isSkipped } from "./check-run-settlement.mjs";
import { duplicateResult, normalizeCheckRun, normalizeCommitStatus, staleResult } from "./check-states.mjs";

function requiredCheckDefinition(check) {
  return { name: check.context, appId: check.app_id ?? null };
}

function requiredCheckDefinitions({ checks, contexts }) {
  if (Array.isArray(checks) && checks.length > 0) {
    return checks.map(requiredCheckDefinition);
  }
  return (contexts ?? []).map((name) => ({ name, appId: null }));
}

function statusResults(name, namedStatuses, exactStatuses) {
  if (exactStatuses.length > 1) {
    return { result: duplicateResult(name) };
  }
  if (exactStatuses.length === 0 && namedStatuses.length > 0) {
    return { result: staleResult(name) };
  }
  return { statuses: exactStatuses };
}

function summarizeResults(name, results) {
  if (results.length === 0) {
    return { bucket: "unknown", name, state: "MISSING" };
  }
  const unknown = results.find((result) => result.bucket === "unknown");
  if (unknown) {
    return { bucket: "unknown", name, state: unknown.state };
  }
  const failed = results.find((result) => result.bucket === "fail");
  if (failed) {
    return { bucket: "fail", name, state: failed.state };
  }
  const pending = results.find((result) => result.bucket === "pending");
  if (pending) {
    return { bucket: "pending", name, state: pending.state };
  }
  return { bucket: "pass", name, state: results[0].state };
}

// evidence is { checkRuns, statuses, headSha }: everything read for the one head being judged.
function requiredCheckResult(definition, { checkRuns, statuses, headSha }) {
  const named = checkRuns.filter((run) => run.name === definition.name);
  const exact = named.filter((run) => run.head_sha === headSha);
  const namedStatuses = statuses.filter((status) => status.context === definition.name);
  const exactStatuses = namedStatuses.filter((status) => status.sha === headSha);
  const runResult = providerRuns(definition, { named, exact, headSha });
  if (runResult.result) {
    return runResult.result;
  }
  const statusResult = statusResults(definition.name, namedStatuses, exactStatuses);
  if (statusResult.result) {
    return statusResult.result;
  }
  if (runResult.runs.length > 0 && statusResult.statuses.length > 0) {
    return duplicateResult(definition.name);
  }
  const results = [
    ...runResult.runs.map((run) => normalizeCheckRun(run, headSha)),
    ...statusResult.statuses.map((status) => normalizeCommitStatus(status, headSha)),
  ];
  return summarizeResults(definition.name, results);
}

function normalizeRequiredChecks(protection, evidence) {
  return requiredCheckDefinitions(protection).map((definition) => requiredCheckResult(definition, evidence));
}

export { isSkipped, normalizeCheckRun, normalizeRequiredChecks };

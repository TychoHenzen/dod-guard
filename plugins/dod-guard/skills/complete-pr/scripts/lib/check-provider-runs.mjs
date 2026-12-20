import { settleRepeatedRuns } from "./check-run-settlement.mjs";
import { providerConflictResult, staleResult } from "./check-states.mjs";

// ASSUMPTION: a run without an app id cannot be shown to share a provider with another run, so
// repeated runs under a requirement with no expected app collapse only when every run names one app.
function oneProvider(runs) {
  const appIds = runs.map((run) => run.app?.id);
  return appIds.every((id) => id !== undefined && id !== null) && new Set(appIds.map(String)).size === 1;
}

// A requirement that names no app, or the any-app id -1, accepts a run from any one provider.
function acceptsAnyProvider(definition) {
  return definition.appId === null || definition.appId === -1;
}

// runs is { named, exact, headSha }: the check runs carrying the requirement's name, the subset on
// the head being judged, and that head.
function anyProviderRuns(name, { named, exact, headSha }) {
  if (exact.length === 0 && named.length > 0) {
    return { result: staleResult(name) };
  }
  if (exact.length > 1 && !oneProvider(exact)) {
    return { result: providerConflictResult(name) };
  }
  return settleRepeatedRuns(name, exact, headSha);
}

function unmatchedProviderResult(name, { named, exact }) {
  if (exact.length > 0) {
    return { bucket: "unknown", name, state: "PROVIDER_MISMATCH" };
  }
  return named.length > 0 ? staleResult(name) : { bucket: "unknown", name, state: "MISSING" };
}

function expectedProviderRuns(definition, runs) {
  const matches = runs.exact.filter((run) => String(run.app?.id) === String(definition.appId));
  if (matches.length > 0 && runs.exact.length > matches.length) {
    return { result: providerConflictResult(definition.name) };
  }
  if (matches.length === 0) {
    return { result: unmatchedProviderResult(definition.name, runs) };
  }
  return settleRepeatedRuns(definition.name, matches, runs.headSha);
}

function providerRuns(definition, runs) {
  return acceptsAnyProvider(definition)
    ? anyProviderRuns(definition.name, runs)
    : expectedProviderRuns(definition, runs);
}

export { providerRuns };

import { checksRunBefore } from "./check-history.mjs";
import { normalizeRequiredChecks } from "./check-normalization.mjs";
import { readCommitStatuses, readExactHeadCheckRuns } from "./commit-check-reads.mjs";
import { ghJson, isHttpNotFound, readNamed } from "./gh-runner.mjs";
import { encodeBranch } from "./git-refs.mjs";

function protectionReadError(protectionEndpoint, result) {
  const detail = result.stderr?.trim() || result.stdout?.trim() || `gh exited with ${result.status}`;
  return new Error(`Failed to read branch protection at ${protectionEndpoint}: ${detail}`);
}

// Returns null when the branch has no required status checks, else the protection's required_status_checks body.
function readStatusCheckProtection(repository, branchName, commandRunner) {
  const branch = encodeBranch(branchName);
  const protectionEndpoint = `repos/${repository}/branches/${branch}/protection/required_status_checks`;
  const protectionResponse = readNamed("branch protection", protectionEndpoint, () =>
    ghJson(["api", protectionEndpoint], [0, 1], commandRunner),
  );
  if (isHttpNotFound(protectionResponse.result)) {
    return null;
  }
  if (protectionResponse.result.status !== 0) {
    throw protectionReadError(protectionEndpoint, protectionResponse.result);
  }
  return protectionResponse.data ?? {};
}

// Null when the base branch requires no status checks, else the protection with the head's runs and statuses.
function readRequiredCheckEvidence(repository, pullRequest, commandRunner) {
  const protection = readStatusCheckProtection(repository, pullRequest.baseBranch, commandRunner);
  if (protection === null) {
    return null;
  }
  const checkRuns = readExactHeadCheckRuns(
    `repos/${repository}/commits/${pullRequest.headSha}/check-runs?per_page=100`,
    commandRunner,
  );
  const statuses = readCommitStatuses(repository, pullRequest.headSha, commandRunner);
  return { checkRuns, headSha: pullRequest.headSha, protection, statuses };
}

// The "require branches to be up to date before merging" rule is the strict flag of the required status checks.
export function readRequiresUpToDateBranches(repository, branchName, commandRunner) {
  return readStatusCheckProtection(repository, branchName, commandRunner)?.strict === true;
}

export function readRequiredChecks(repository, pullRequest, commandRunner) {
  const evidence = readRequiredCheckEvidence(repository, pullRequest, commandRunner);
  if (evidence === null) {
    return [];
  }
  return normalizeRequiredChecks(evidence.protection, evidence);
}

// Protection keeps no history and GitHub merged only once every check then required passed, so a check
// required today with no run or status on the merged head was not required then, unless it had already run
// in the repository before the merge. That one stays MISSING and fails. When every check is dropped as
// not yet existing, the result says so: { checks: [], predatesRequiredChecks: true }. An empty list from a
// branch with no required checks at all stays "required checks missing or empty" (PBI #948 AC-3).
// The live gate keeps readRequiredChecks. A snapshot passes one shared history, so the scan's cost is
// bounded across all its pull requests; a single caller may leave it out.
export function readMergedRequiredChecks(repository, pullRequest, commandRunner, history) {
  const checks = readRequiredChecks(repository, pullRequest, commandRunner);
  const missing = checks.filter((check) => check.state === "MISSING").map((check) => check.name);
  if (missing.length === 0) {
    return checks;
  }
  const alreadyRan = checksRunBefore(
    repository,
    { baseSha: pullRequest.baseSha, names: missing, history },
    commandRunner,
  );
  const kept = checks.filter((check) => check.state !== "MISSING" || alreadyRan.has(check.name));
  if (kept.length === 0) {
    return { checks: [], predatesRequiredChecks: true };
  }
  return kept;
}

export { readRequiredCheckEvidence };

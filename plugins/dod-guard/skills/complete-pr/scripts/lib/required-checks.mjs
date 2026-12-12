import { normalizeRequiredChecks } from "./check-normalization.mjs";
import { checksSkippedByRuns } from "./checks-skipped-by-runs.mjs";
import { errorMessage, ghJson, ghJsonPages, ghJsonPagesData, isHttpNotFound, readNamed } from "./gh-runner.mjs";
import { encodeBranch } from "./git-refs.mjs";

const HTTP_TRANSIENT_SERVER_ERROR = /HTTP 5\d{2}/;

function readExactHeadCheckRuns(endpoint, commandRunner) {
  return readNamed("exact-head check runs", endpoint, () => {
    try {
      return ghJsonPages(endpoint, "check_runs", commandRunner);
    } catch (error) {
      if (!HTTP_TRANSIENT_SERVER_ERROR.test(errorMessage(error))) {
        throw error;
      }
      return ghJsonPages(endpoint, "check_runs", commandRunner);
    }
  });
}

function pageStatuses(page) {
  if (Array.isArray(page?.statuses)) {
    return page.statuses;
  }
  return [];
}

function protectionReadError(protectionEndpoint, result) {
  const detail = result.stderr?.trim() || result.stdout?.trim() || `gh exited with ${result.status}`;
  return new Error(`Failed to read branch protection at ${protectionEndpoint}: ${detail}`);
}

function readCommitStatuses(repository, headSha, commandRunner) {
  const statusEndpoint = `repos/${repository}/commits/${headSha}/status?per_page=100`;
  const statusPages = readNamed("commit statuses", statusEndpoint, () =>
    ghJsonPagesData(statusEndpoint, commandRunner),
  );
  const statusSha = statusPages.map((page) => page?.sha).find(Boolean) ?? null;
  return statusPages.flatMap((page) =>
    pageStatuses(page).map((status) => ({ ...status, sha: status.sha ?? statusSha })),
  );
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

// Returns null when the base branch requires no status checks, else the protection with the head's check runs and statuses.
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

// Names the required checks that pass only because the workflow runs in runIds skipped them.
export function readRequiredChecksSkippedByRuns(repository, pullRequest, runIds, commandRunner) {
  const evidence = readRequiredCheckEvidence(repository, pullRequest, commandRunner);
  if (evidence === null) {
    return [];
  }
  const checks = normalizeRequiredChecks(evidence.protection, evidence);
  return checksSkippedByRuns(checks, { checkRuns: evidence.checkRuns, headSha: evidence.headSha, runIds });
}

// Protection keeps no history and GitHub merged only once every check then required passed, so a check
// required today with no run or status on the merged head was not required then. Only MISSING is dropped, and
// an empty list stays "required checks missing or empty" (PBI #948 AC-3). The live gate keeps readRequiredChecks.
export function readMergedRequiredChecks(repository, pullRequest, commandRunner) {
  return readRequiredChecks(repository, pullRequest, commandRunner).filter((check) => check.state !== "MISSING");
}

export { readExactHeadCheckRuns };

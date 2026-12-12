// Flow fixtures shared by the complete-pr test files: convergence calls, merging pull sequences, and REST readers.
import { protectionEndpoint, pull, requiredCheckNames } from "./complete-pr.test-support.mjs";
import { GitHubClient } from "./github-client.mjs";
import { headShaField } from "./github-client.test-support.mjs";
import { waitForHeadConvergence } from "./head-convergence.mjs";

// Converges a ready pull request at headSha on head-2 with a zero-delay poll of headPollLimit reads.
export function convergeAt(client, headSha, headPollLimit) {
  return waitForHeadConvergence(client, {
    expectedHead: "head-2",
    initialPullRequest: pull({ headSha, isDraft: false }),
    options: { headPollLimit, pollMs: 0 },
    repository: client.repositoryDetails,
  });
}

// The pull request reads of a merge loop: a draft, three ready reads, then the read that shows the merge.
export function mergingPulls(state) {
  return [
    pull(),
    ...Array.from({ length: 3 }, () => pull({ isDraft: false })),
    pull({ isDraft: false, mergeCommitSha: "merge-1", state }),
  ];
}

// A required-check reader over a protected base branch whose check runs are the given list.
export function protectedRestReader(checkRuns) {
  return restChecksReader({ protection: protectedRequiredChecks(), checkRuns });
}

// Answers the REST required-check reads for head-1 and fails any other command, including gh pr checks.
function restChecksRunner({ protection, checkRuns = [] }) {
  return (args) => {
    const endpoint = args.find((value) => typeof value === "string" && value.startsWith("repos/"));
    if (endpoint === protectionEndpoint) {
      return protection;
    }
    if (endpoint === "repos/owner/repo/commits/head-1/check-runs?per_page=100") {
      // biome-ignore lint/style/useNamingConvention: object keys mirror the GitHub REST field names.
      return { stderr: "", status: 0, stdout: JSON.stringify({ check_runs: checkRuns }) };
    }
    if (endpoint === "repos/owner/repo/commits/head-1/status?per_page=100") {
      return { stderr: "", status: 0, stdout: JSON.stringify({ sha: "head-1", statuses: [] }) };
    }
    throw new Error(`Unexpected command: ${args.join(" ")}`);
  };
}

function protectedRequiredChecks() {
  // biome-ignore lint/style/useNamingConvention: object keys mirror the GitHub REST field names.
  const checks = requiredCheckNames.map((context) => ({ app_id: 15_368, context }));
  return { stderr: "", status: 0, stdout: JSON.stringify({ checks }) };
}

const FIRST_RUN_ID = 1000;
const RUNS_PER_CHECK = 2;

// Each required check ran twice on the head, in two check suites, and passed both times.
export function twoPassingRunsPerCheck() {
  return requiredCheckNames.flatMap((name, index) =>
    [0, 1]
      .map((offset) => FIRST_RUN_ID + RUNS_PER_CHECK * index + offset)
      .map((id) => ({
        id,
        app: { id: 15_368 },
        conclusion: "success",
        [headShaField]: "head-1",
        name,
        status: "completed",
      })),
  );
}

// Each required check passed on the head, then failed on a later run.
export function newestRunFailsPerCheck() {
  return twoPassingRunsPerCheck().map((run) => {
    const isLater = run.id % RUNS_PER_CHECK === 1;
    if (isLater) {
      return { ...run, conclusion: "failure" };
    }
    return run;
  });
}

// The real REST required-check reader over restChecksRunner, for FixtureClient's requiredChecksReader option.
export function restChecksReader(responses) {
  const reader = new GitHubClient("owner/repo", 24, restChecksRunner(responses));
  return (pullRequest) => reader.getRequiredChecks(pullRequest);
}

// The real REST reader of required checks that only the given runs skipped, for FixtureClient's skippedChecksReader option.
export function restSkippedChecksReader(responses) {
  const reader = new GitHubClient("owner/repo", 24, restChecksRunner(responses));
  return (pullRequest, runIds) => reader.getRequiredChecksSkippedByRuns(pullRequest, runIds);
}

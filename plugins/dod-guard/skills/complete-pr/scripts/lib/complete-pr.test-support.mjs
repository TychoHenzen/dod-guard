// Fixtures shared by the complete-pr orchestration tests.

export { FixtureClient } from "./fixture-client.test-support.mjs";
export { passingChecks, pendingChecks } from "./fixture-client-options.test-support.mjs";

export const requiredCheckNames = ["build-test", "plugin-config", "static-analysis", "package-integrity"];
export const mutationCallNames = ["markReady", "enableRepositoryAutoMerge", "dispatch", "mergePullRequest"];
export const protectionEndpoint = "repos/owner/repo/branches/master/protection/required_status_checks";

export const immediateOptions = {
  ciRunPollLimit: 2,
  completion: { record: () => ({ records: [] }) },
  issuePollLimit: 2,
  pollLimit: 8,
  pollMs: 0,
  updatePollLimit: 2,
};

// Inputs that make the shared repository and pull request gates stop, with the code they stop on.
export const sequenceCases = [
  ["cross_repository_head", { pullOverrides: { isCrossRepository: true } }],
  ["wrong_base_branch", { pullOverrides: { baseBranch: "release" } }],
  ["default_branch_head", { pullOverrides: { headBranch: "master" } }],
  ["missing_permission", { repository: { canPush: false } }],
];

export function pull(overrides = {}) {
  return {
    baseBranch: "master",
    baseSha: "base-1",
    headBranch: "codex/24-complete-pr",
    headRepository: "owner/repo",
    headSha: "head-1",
    isCrossRepository: false,
    isDraft: true,
    mergeCommitSha: null,
    mergeState: "BLOCKED",
    mergeable: "MERGEABLE",
    number: 24,
    state: "OPEN",
    ...overrides,
  };
}

export function unresolvedThread(overrides = {}) {
  return {
    author: "pr-author",
    id: "thread-1",
    outdated: false,
    path: "src/a.mjs",
    url: "https://github.com/owner/repo/pull/24#discussion_r1",
    ...overrides,
  };
}

export function createFixtureLocalGit(result = { branch: "deleted", currentCheckout: "switched_to_default" }) {
  const calls = [];
  return {
    calls,
    cleanupBranch(branchName, defaultBranch, options) {
      calls.push([branchName, defaultBranch, options]);
      return result;
    },
  };
}

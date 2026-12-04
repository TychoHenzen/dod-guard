// A GitHub client double for a pull request that is behind its base and gets one branch update.
import { FixtureClient, passingChecks, pendingChecks, pull } from "../complete-pr.test-support.mjs";

// The PR read before the update still reports base-1 while the base branch already points at base-2.
export function laggingBaseClient(overrides = {}) {
  return new FixtureClient({
    baseRefs: [{ sha: "base-2" }],
    checks: [pendingChecks, passingChecks],
    commits: { "head-2": { parents: ["head-1", "base-2"], sha: "head-2" } },
    pulls: [
      pull(),
      pull({ isDraft: false }),
      pull({ isDraft: false }),
      pull({ isDraft: false, mergeState: "BEHIND" }),
      pull({ baseSha: "base-2", headSha: "head-2", isDraft: false }),
      pull({ baseSha: "base-2", headSha: "head-2", isDraft: false }),
      pull({ headSha: "head-2", isDraft: false, mergeCommitSha: "merge-1", state: "MERGED" }),
    ],
    refs: [{ sha: "head-2" }, null],
    ...overrides,
  });
}

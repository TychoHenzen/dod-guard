// The merge loop around a route's completion step, for the tests of what the helper records after a merge:
// pull request reads that end merged, a recorder that notes each merge it is asked to record, and the options.
import { createFixtureLocalGit, immediateOptions, pull } from "../complete-pr.test-support.mjs";

export const mergedPull = () => pull({ isDraft: false, mergeCommitSha: "merge-1", state: "MERGED" });

// Open ready reads until the merge, then the merged state, as in the pre-mutation gate's rerun case.
export function mergingPulls() {
  return [pull({ isDraft: false }), pull({ isDraft: false }), pull({ isDraft: false }), mergedPull()];
}

// Notes each merge it records and whether the remote branch was already deleted at that moment.
export function spyRecorder(client, outcome) {
  const seen = [];
  return {
    seen,
    record: (merge) => {
      seen.push({ merge, cleanedUp: client.calls.some(([name]) => name === "deleteBranchRef") });
      return outcome();
    },
  };
}

export function routeOptions(completion, extra = {}) {
  return { ...immediateOptions, completion, localGit: createFixtureLocalGit(), ...extra };
}

export function callsNamed(client, callName) {
  return client.calls.filter(([name]) => name === callName);
}

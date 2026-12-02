import { headParents, parentsMatch, readHead, readMergeHead } from "./conflict-triage-checkout.mjs";
import { SHA, TriageStop } from "./conflict-triage-git.mjs";
import { SUBMODULE_UPDATE } from "./submodule-sync.mjs";

// Recognizing and undoing this run's own merge: the in-progress merge a stop
// aborts, and the unpushed merge commit a rerun finds on the trusted head.

// This run's unpushed merge commit and its parents, or null when HEAD is the
// trusted head, a merge is in progress, or HEAD is not a merge onto it.
function unpushedMerge(git, trustedHead) {
  const head = readHead(git);
  if (head === trustedHead || readMergeHead(git) !== null) {
    return null;
  }
  const parents = headParents(git);
  return parents.length === 2 && parents[0] === trustedHead ? { head, parents } : null;
}

// A stop after commit leaves the merge commit on the branch, because the
// triage never moves a branch back. A rerun recognizes that commit from git
// alone, as a two-parent commit on the trusted head with no merge in progress,
// and names the safe next step instead of failing on local_head_mismatch.
export function detectPendingMerge(git, trustedHead) {
  const pending = SHA.test(trustedHead ?? "") ? unpushedMerge(git, trustedHead) : null;
  if (pending === null) {
    return;
  }
  throw new TriageStop("own_merge_pending", "The checkout holds an unpushed triage merge commit.", {
    // The record prints this as one line, so it names the merge commit by its
    // mergeSha field instead of repeating the SHA.
    decisionNeeded:
      "Push the merge commit if the head and base are unchanged and validation passes on it; else the owner " +
      `runs \`git reset --keep ${trustedHead}\`, which the triage never runs.`,
    mergeSha: pending.head,
    parents: pending.parents,
    recordedBase: pending.parents[1],
    trustedHead,
  });
}

// start moved each submodule to the commit the merge recorded, and the abort
// moves only the outer repository back, so the submodules follow it here. A
// submodule git refuses to move, for example one holding its own edits, is
// reported and never forced, because the abort itself has already happened.
export function abortOwnMerge(git, recordedBase) {
  const mergeHead = readMergeHead(git);
  if (mergeHead === null) {
    return "none";
  }
  if (mergeHead !== recordedBase) {
    return "not-owned";
  }
  git(["merge", "--abort"]);
  try {
    git([...SUBMODULE_UPDATE]);
  } catch {
    return "aborted-submodules-stale";
  }
  return "aborted";
}

export function resolutionSource(git, trustedHead, recordedBase) {
  const mergeHead = readMergeHead(git);
  if (mergeHead === recordedBase) {
    return "";
  }
  if (mergeHead === null && parentsMatch(headParents(git), trustedHead, recordedBase)) {
    return "HEAD";
  }
  throw new TriageStop("merge_not_owned", "The checkout does not hold this run's merge.", {
    expected: recordedBase,
    observed: mergeHead ?? readHead(git),
  });
}

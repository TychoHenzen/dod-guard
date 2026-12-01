import { headParents, listConflicts, parentsMatch, readHead, readMergeHead } from "./conflict-triage-checkout.mjs";
import { TriageStop } from "./conflict-triage-git.mjs";

export function checkProvenance(git, { trustedHead, recordedBase }) {
  const parents = headParents(git);
  if (!parentsMatch(parents, trustedHead, recordedBase)) {
    throw new TriageStop(
      "provenance_mismatch",
      "The merge commit must have exactly the trusted head and the recorded base as parents.",
      { expected: [trustedHead, recordedBase], observed: parents },
    );
  }
  return readHead(git);
}

// A first commit needs this run's merge in progress, no unmerged path, and a message.
function assertMergeReady(git, { message, recordedBase }) {
  if (readMergeHead(git) !== recordedBase) {
    throw new TriageStop("merge_not_owned", "The checkout does not hold this run's merge.", { expected: recordedBase });
  }
  const unmerged = listConflicts(git);
  if (unmerged.length > 0) {
    throw new TriageStop("unmerged_paths", "Unmerged paths remain.", {
      paths: unmerged.map((conflict) => conflict.path),
    });
  }
  if (message.trim() === "") {
    throw new TriageStop("message_missing", "The merge commit needs a message.");
  }
}

export function commitMerge(git, { trustedHead, recordedBase, message = "", amend = false }) {
  const run = { recordedBase, trustedHead };
  if (amend) {
    checkProvenance(git, run);
    git(["commit", "--amend", "--no-edit"]);
    return checkProvenance(git, run);
  }
  assertMergeReady(git, { message, recordedBase });
  git(["commit", "-m", message]);
  return checkProvenance(git, run);
}

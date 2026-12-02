import { TriageStop } from "./conflict-triage-git.mjs";
import { abortOwnMerge } from "./conflict-triage-own-merge.mjs";
import { SUBMODULE_UPDATE } from "./submodule-sync.mjs";

// Submodules during a triage. The merge moves each submodule pointer in the
// index but leaves the submodule's working tree at the trusted head's commit,
// so start moves the submodules after it merges, and verify refuses a
// resolution that records any pointer other than the one the merge produced.

const GITLINK_MODE = "160000";

// Returns git's reason when a submodule could not move, or null when all did.
function submoduleUpdateFailure(git) {
  try {
    git([...SUBMODULE_UPDATE]);
    return null;
  } catch (error) {
    return error.message;
  }
}

// The commit the index records for each submodule path, as {path: sha}. A
// conflicted submodule has no stage-0 entry, and start stops on it anyway.
export function readGitlinks(git) {
  const gitlinks = {};
  for (const entry of git(["ls-files", "-s", "-z"]).stdout.split("\0").filter(Boolean)) {
    const tab = entry.indexOf("\t");
    const [mode, sha, stage] = entry.slice(0, tab).split(" ");
    if (mode === GITLINK_MODE && stage === "0") {
      gitlinks[entry.slice(tab + 1)] = sha;
    }
  }
  return gitlinks;
}

// A failed update would leave a submodule at the trusted head's commit, where
// a whole-tree add records it over the base's pointer, so the run stops and
// aborts its merge instead of carrying on.
export function moveMergedSubmodules(git, { recordedBase, trustedHead }) {
  const failure = submoduleUpdateFailure(git);
  if (failure === null) {
    return;
  }
  throw new TriageStop("submodule_update_failed", "Git could not move a submodule to the commit the merge records.", {
    decisionNeeded:
      "Make each submodule's recorded commit reachable and clear any edits inside the submodule, " +
      "then run /complete-pr again.",
    error: failure,
    merge: abortOwnMerge(git, recordedBase),
    recordedBase,
    trustedHead,
  });
}

// No triage decision covers a submodule: a conflicted one stops the run as
// unclassified. So every pointer in the resolution must be the one the merge
// produced, which start saved, and a pointer the resolution added, dropped or
// moved, such as the trusted head's commit staged by `git add -A`, is a problem.
export function gitlinkProblems(git, merged) {
  const staged = readGitlinks(git);
  const paths = [...new Set([...Object.keys(merged), ...Object.keys(staged)])].sort();
  return paths
    .filter((path) => merged[path] !== staged[path])
    .map((path) => ({
      path,
      problem: `submodule pointer ${staged[path] ?? "missing"} is not the merge result ${merged[path] ?? "(none)"}`,
    }));
}

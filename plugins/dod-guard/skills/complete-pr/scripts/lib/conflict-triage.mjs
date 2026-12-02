import { TRIAGE_LIMITS } from "../../../../lib/handoff-limits.mjs";
import { listConflicts, readMergeHead } from "./conflict-triage-checkout.mjs";
import { classifyConflicts } from "./conflict-triage-classify.mjs";
import { validateGenerators } from "./conflict-triage-generators.mjs";
import { TriageStop } from "./conflict-triage-git.mjs";
import { abortOwnMerge } from "./conflict-triage-own-merge.mjs";
import { checkPreconditions } from "./conflict-triage-preconditions.mjs";
import { moveMergedSubmodules, readGitlinks } from "./conflict-triage-submodules.mjs";

// The rules these mechanics enforce live in standards/conflict-triage.md. This
// module owns only the deterministic git steps, and it fails closed: every
// unexpected state is a TriageStop that names what was expected and observed.

const STOP_CLASSES = Object.freeze(["binary", "modify-delete", "unclassified", "undeclared-generated"]);
const OVERSIZED_DECISION =
  `Merge the default branch by hand; a triage takes ${TRIAGE_LIMITS.conflicts} paths ` +
  `of ${TRIAGE_LIMITS.path} characters at most.`;

// The record lists each conflicted path on one line and holds a fixed number of
// them (lib/handoff-limits.mjs), so a merge with more paths, or a longer one,
// stops before any stage. Its paths go to the caller, never to the record.
function oversizedStop(git, listed, { recordedBase, trustedHead }) {
  const long = listed.filter((conflict) => conflict.path.length > TRIAGE_LIMITS.path).map((conflict) => conflict.path);
  if (listed.length <= TRIAGE_LIMITS.conflicts && long.length === 0) {
    return;
  }
  throw new TriageStop(
    "oversized_conflicts",
    "The merge has more conflicted paths, or a longer one, than a triage takes.",
    {
      count: listed.length,
      decisionNeeded: OVERSIZED_DECISION,
      longPaths: long,
      merge: abortOwnMerge(git, recordedBase),
      recordedBase,
      trustedHead,
    },
  );
}

function classifyStartedMerge(git, { generators, recordedBase, trustedHead }) {
  const mergeHead = readMergeHead(git);
  if (mergeHead !== recordedBase) {
    throw new TriageStop("merge_not_started", "Git did not start a merge with the recorded base.", {
      expected: recordedBase,
      merge: abortOwnMerge(git, recordedBase),
      observed: mergeHead,
    });
  }
  const listed = listConflicts(git);
  oversizedStop(git, listed, { recordedBase, trustedHead });
  const conflicts = classifyConflicts(git, listed, generators);
  const blocked = conflicts.filter((conflict) => STOP_CLASSES.includes(conflict.class));
  if (blocked.length > 0) {
    throw new TriageStop("unresolvable_paths", "Some conflicted paths cannot be triaged automatically.", {
      conflicts,
      decisionNeeded: "Resolve each listed path by hand or state which side wins, then run /complete-pr again.",
      merge: abortOwnMerge(git, recordedBase),
      paths: blocked.map((conflict) => `${conflict.path} (${conflict.class})`),
      recordedBase,
      trustedHead,
    });
  }
  return { conflicts, gitlinks: readGitlinks(git), recordedBase, trustedHead };
}

// beforeMerge runs once every precondition holds and before git merges, so the
// caller can persist the recorded base that abort needs; if it throws, nothing
// has changed. After the merge starts, a stop aborts it itself, and an
// unexpected git failure aborts it here, so no run leaves a merge behind.
export function startTriage(git, input, { beforeMerge = () => undefined } = {}) {
  const generators = validateGenerators(input.generators ?? []);
  const { recordedBase, trustedHead } = checkPreconditions(git, input);
  beforeMerge({ recordedBase, trustedHead });
  try {
    git(["merge", "--no-ff", "--no-commit", recordedBase], [0, 1]);
    moveMergedSubmodules(git, { recordedBase, trustedHead });
    return classifyStartedMerge(git, { generators, recordedBase, trustedHead });
  } catch (error) {
    if (!(error instanceof TriageStop)) {
      abortOwnMerge(git, recordedBase);
    }
    throw error;
  }
}

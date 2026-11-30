import { TRIAGE_LIMITS } from "../../../../lib/handoff-limits.mjs";
import {
  headParents,
  listConflicts,
  parentsMatch,
  pendingPaths,
  readHead,
  readMergeHead,
} from "./conflict-triage-checkout.mjs";
import { classifyConflicts } from "./conflict-triage-classify.mjs";
import { validateGenerators } from "./conflict-triage-generators.mjs";
import { TriageStop } from "./conflict-triage-git.mjs";
import { abortOwnMerge } from "./conflict-triage-own-merge.mjs";
import { checkPreconditions } from "./conflict-triage-preconditions.mjs";

// The rules these mechanics enforce live in standards/conflict-triage.md. This
// module owns only the deterministic git steps, and it fails closed: every
// unexpected state is a TriageStop that names what was expected and observed.

const STOP_CLASSES = Object.freeze(["binary", "modify-delete", "unclassified", "undeclared-generated"]);

// ASSUMPTION: git reports a refused push with one of these phrases; any other
// push failure is treated as uncertain, read back, and retried once.
const PUSH_REJECTED = /\[rejected\]|\[remote rejected\]|non-fast-forward|fetch first|stale info/i;
const PUSH_STOP_REASONS = new Map([
  ["push_failed", "The push failed, and its one retry failed too."],
  ["push_rejected", "The remote rejected the push."],
]);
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
  return { conflicts, recordedBase, trustedHead };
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
    return classifyStartedMerge(git, { generators, recordedBase, trustedHead });
  } catch (error) {
    if (!(error instanceof TriageStop)) {
      abortOwnMerge(git, recordedBase);
    }
    throw error;
  }
}

function checkProvenance(git, { trustedHead, recordedBase }) {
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

export function commitMerge(git, { trustedHead, recordedBase, message = "", amend = false }) {
  if (amend) {
    checkProvenance(git, { recordedBase, trustedHead });
    git(["commit", "--amend", "--no-edit"]);
  } else {
    if (readMergeHead(git) !== recordedBase) {
      throw new TriageStop("merge_not_owned", "The checkout does not hold this run's merge.", {
        expected: recordedBase,
      });
    }
    if (listConflicts(git).length > 0) {
      throw new TriageStop("unmerged_paths", "Unmerged paths remain.", {
        paths: listConflicts(git).map((conflict) => conflict.path),
      });
    }
    if (message.trim() === "") {
      throw new TriageStop("message_missing", "The merge commit needs a message.");
    }
    git(["commit", "-m", message]);
  }
  return checkProvenance(git, { recordedBase, trustedHead });
}

function tryPush(git, args) {
  try {
    git(args);
    return null;
  } catch (error) {
    return error.message;
  }
}

// A failed ls-remote leaves the remote head unknown instead of ending the run,
// so a network failure still reaches the retry and the stop with both SHAs.
const REMOTE_UNKNOWN = "unknown";

function readRemoteHead(git, remote, branch) {
  try {
    const line = git(["ls-remote", remote, `refs/heads/${branch}`]).stdout.trim();
    return line ? line.split(/\s+/)[0] : null;
  } catch {
    return REMOTE_UNKNOWN;
  }
}

// Git can report an error after the remote ref already moved, so an uncertain
// failure whose readback shows the merge commit means the push landed. Any
// other uncertain failure gets one identical retry; a rejection never does.
function pushWithOneRetry(git, args, readBack, mergeSha) {
  const failure = tryPush(git, args);
  if (failure === null) {
    return null;
  }
  if (PUSH_REJECTED.test(failure)) {
    return { code: "push_rejected", failure };
  }
  if (readBack() === mergeSha) {
    return null;
  }
  const retry = tryPush(git, args);
  if (retry === null) {
    return null;
  }
  return { code: PUSH_REJECTED.test(retry) ? "push_rejected" : "push_failed", failure: retry };
}

function assertPullRequestUnchanged(pullRequest, { trustedHead, recordedBase }) {
  if (pullRequest.headSha !== trustedHead) {
    throw new TriageStop("head_moved", "The pull request head changed during the run.", {
      expected: trustedHead,
      observed: pullRequest.headSha,
    });
  }
  if (pullRequest.baseSha !== recordedBase) {
    throw new TriageStop("base_moved", "The pull request base changed during the run.", {
      expected: recordedBase,
      observed: pullRequest.baseSha,
    });
  }
}

export async function pushMerge(git, { remote = "origin", branch, trustedHead, recordedBase, readPullRequest }) {
  const mergeSha = checkProvenance(git, { recordedBase, trustedHead });
  const pending = pendingPaths(git);
  if (pending.length > 0) {
    throw new TriageStop("worktree_dirty", "The worktree has changes outside the merge commit.", { paths: pending });
  }
  assertPullRequestUnchanged(await readPullRequest(), { recordedBase, trustedHead });
  const readBack = () => readRemoteHead(git, remote, branch);
  const failed = pushWithOneRetry(git, ["push", remote, `${mergeSha}:refs/heads/${branch}`], readBack, mergeSha);
  if (failed) {
    // The record prints the reason as one line, so git's own output goes in
    // the details for the caller instead.
    throw new TriageStop(failed.code, PUSH_STOP_REASONS.get(failed.code), {
      expected: mergeSha,
      observed: readBack(),
      output: failed.failure,
      trustedHead,
    });
  }
  const remoteHead = readBack();
  if (remoteHead !== mergeSha) {
    throw new TriageStop("readback_mismatch", "The remote head does not read back as the merge commit.", {
      expected: mergeSha,
      observed: remoteHead,
    });
  }
  return { mergeSha, parents: [trustedHead, recordedBase], remoteHead };
}

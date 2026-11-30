import { pendingPaths } from "./conflict-triage-checkout.mjs";
import { checkProvenance } from "./conflict-triage-commit.mjs";
import { TriageStop } from "./conflict-triage-git.mjs";
import { pushWithOneRetry, readRemoteHead } from "./conflict-triage-remote.mjs";

const PUSH_STOP_REASONS = new Map([
  ["push_failed", "The push failed, and its one retry failed too."],
  ["push_rejected", "The remote rejected the push."],
]);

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
  const args = ["push", remote, `${mergeSha}:refs/heads/${branch}`];
  const failed = pushWithOneRetry({ args, git, mergeSha, readBack });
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

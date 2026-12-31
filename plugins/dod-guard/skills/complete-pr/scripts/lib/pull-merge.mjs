// REST merge transport: preserve the expected-head guard for either authorized method.
import { CompletionError } from "./completion-error.mjs";
import { errorMessage, ghJson } from "./gh-runner.mjs";

// A guardedPull names one pull request and the head SHA the caller trusts: { repository, pullNumber, expectedHead }.
function readMergeAfterFailure({ guardedPull, error, commandRunner, readPullRequest }) {
  const { repository, pullNumber, expectedHead } = guardedPull;
  let pullRequest;
  try {
    pullRequest = readPullRequest(repository, pullNumber, commandRunner);
  } catch (readError) {
    throw new CompletionError(
      "merge_ambiguous",
      `Merge failed (${errorMessage(error)}); pull request readback failed (${errorMessage(readError)}).`,
      { cause: readError },
    );
  }
  if (pullRequest.state === "MERGED") {
    if (pullRequest.headSha !== expectedHead) {
      throw new CompletionError(
        "unexpected_head_change",
        `Pull request head changed from ${expectedHead} to ${pullRequest.headSha}.`,
        { cause: error },
      );
    }
    return { merged: true, sha: pullRequest.mergeCommitSha };
  }
  throw error;
}

function squashMessageFields({ title, body }, method) {
  if (method !== "squash") return [];
  if (!(title?.trim() && body?.trim())) {
    throw new CompletionError("squash_message_missing", "Explicit squash message required.");
  }
  return ["-f", `commit_title=${title}`, "-f", `commit_message=${body}`];
}

function mergeArgs(guardedPull) {
  const { repository, pullNumber, expectedHead, method = "merge" } = guardedPull;
  if (!["merge", "squash"].includes(method)) {
    throw new CompletionError("invalid_merge_method", "Unknown merge method.");
  }
  return [
    "api",
    "--method",
    "PUT",
    `repos/${repository}/pulls/${pullNumber}/merge`,
    "-f",
    `sha=${expectedHead}`,
    "-f",
    `merge_method=${method}`,
    ...squashMessageFields(guardedPull, method),
  ];
}

export function mergeGuardedPull(guardedPull, commandRunner, readPullRequest) {
  const args = mergeArgs(guardedPull);
  let data;
  try {
    ({ data } = ghJson(args, [0], commandRunner));
  } catch (error) {
    return readMergeAfterFailure({ guardedPull, error, commandRunner, readPullRequest });
  }
  if (data?.merged !== true) {
    const message = data?.message ?? `Pull request #${guardedPull.pullNumber} was not merged.`;
    throw new CompletionError("merge_failed", message);
  }
  return data;
}

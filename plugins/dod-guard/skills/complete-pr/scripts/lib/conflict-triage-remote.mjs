// ASSUMPTION: git reports a refused push with one of these phrases; any other
// push failure is treated as uncertain, read back, and retried once.
const PUSH_REJECTED = /\[rejected\]|\[remote rejected\]|non-fast-forward|fetch first|stale info/i;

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

export function readRemoteHead(git, remote, branch) {
  try {
    const line = git(["ls-remote", remote, `refs/heads/${branch}`]).stdout.trim();
    return line ? line.split(/\s+/)[0] : null;
  } catch {
    return REMOTE_UNKNOWN;
  }
}

function retryPush({ args, git }) {
  const failure = tryPush(git, args);
  if (failure === null) {
    return null;
  }
  return { code: PUSH_REJECTED.test(failure) ? "push_rejected" : "push_failed", failure };
}

// Git can report an error after the remote ref already moved, so an uncertain
// failure whose readback shows the merge commit means the push landed. Any
// other uncertain failure gets one identical retry; a rejection never does.
export function pushWithOneRetry(push) {
  const failure = tryPush(push.git, push.args);
  if (failure === null) {
    return null;
  }
  if (PUSH_REJECTED.test(failure)) {
    return { code: "push_rejected", failure };
  }
  if (push.readBack() === push.mergeSha) {
    return null;
  }
  return retryPush(push);
}

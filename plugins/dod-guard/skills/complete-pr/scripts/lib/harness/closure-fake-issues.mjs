// The fake GitHub's replies to issue, comment and pull request REST calls.
import { argValue, methodOf, ok } from "./closure-fake-calls.mjs";

function commentsReply(state, target, args) {
  if (methodOf(args) !== "POST") return ok([target.comments]);
  target.comments.push({ id: state.nextComment++, body: argValue(args, "body=") });
  return ok({});
}

// A fake told to ignore closes accepts the write and leaves the issue as it was.
function issueWrite(state, target, args) {
  if (!state.ignoreClose) {
    target.state = argValue(args, "state=");
    target.state_reason = argValue(args, "state_reason=");
  }
  return ok({});
}

function issueReply(state, args, endpoint) {
  const [, number, comments] = /^repos\/[^/]+\/[^/]+\/issues\/(\d+)(\/comments)?/.exec(endpoint);
  const target = state.issues.get(Number(number));
  if (comments) return commentsReply(state, target, args);
  if (methodOf(args) === "PATCH") return issueWrite(state, target, args);
  return ok({
    number: target.number,
    state: target.state,
    state_reason: target.state_reason ?? null,
    body: target.body,
  });
}

function commentEdit(state, args, endpoint) {
  const id = Number(endpoint.split("/").pop());
  for (const target of state.issues.values()) {
    const comment = target.comments.find((candidate) => candidate.id === id);
    if (comment) comment.body = argValue(args, "body=");
  }
  return ok({});
}

function pullReply(state, endpoint) {
  const live = state.pulls.get(Number(endpoint.split("/").pop()));
  return ok({
    number: live.number,
    merged_at: live.mergedAt,
    merge_commit_sha: live.mergeCommit.oid,
    head: { sha: live.head.sha },
    base: { ref: live.base.ref },
  });
}

export { commentEdit, issueReply, pullReply };

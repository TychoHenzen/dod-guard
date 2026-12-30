// Closes one planned issue: comment, close, readback. A replaced original also
// re-reads every root first, so the close never rests on the snapshot alone.

import { requireBodyOnly } from "./closure-body-live.mjs";
import { confirmSplits } from "./closure-confirm-split.mjs";
import { closeIssue, gh, postComment, readComments, readIssue } from "./closure-github.mjs";
import { parseCompletionRecord, recordComments } from "./closure-records.mjs";
import { ClosureStop } from "./closure-stop.mjs";

const ROOT_KEYS = ["pullRequest", "mergeCommit", "trustedHeadSha"];

function recordMatches(record, delivery) {
  if (record?.requiredChecks !== "pass" || record.pendingRows.length > 0) {
    return false;
  }
  return ROOT_KEYS.every((key) => record[key] === delivery[key]);
}

function pullMatches(pull, delivery) {
  return (
    Boolean(pull?.merged_at) &&
    pull.merge_commit_sha === delivery.mergeCommit &&
    pull.head?.sha === delivery.trustedHeadSha
  );
}

function confirmRoot(api, issue, delivery) {
  const { root } = delivery;
  const { record, error } = parseCompletionRecord(readComments(api, root));
  const pull = gh(api.runner, ["api", `repos/${api.repository}/pulls/${delivery.pullRequest}`]);
  if (recordMatches(record, delivery) && pullMatches(pull, delivery)) {
    return;
  }
  const reason = error ?? "record or pull request changed";
  throw new ClosureStop(`root #${root} no longer verifies (${reason})`, { issue, root });
}

function readState(api, number, { bodyOnly = null, requireRecord = false } = {}) {
  const issue = readIssue(api, number);
  const comments = readComments(api, number);
  if (bodyOnly) requireBodyOnly(api, { number, bodyOnly, requireRecord }, { issue, comments });
  const evidence = recordComments(comments, "closure");
  return { state: issue?.state ?? null, stateReason: issue?.state_reason ?? null, evidenceComments: evidence.length };
}

function requireWritable(before, close) {
  if (before.evidenceComments > 1) {
    throw new ClosureStop(`issue #${close.issue} has duplicate closure evidence`, before);
  }
  if (before.state === "closed" && before.evidenceComments === 0) {
    throw new ClosureStop(`issue #${close.issue} was closed outside this plan`, before);
  }
}

function requireClosedAsPlanned(after, close) {
  const closed = after.state === "closed" && after.stateReason === close.stateReason;
  if (!closed || after.evidenceComments !== 1) {
    throw new ClosureStop(`issue #${close.issue} readback disagrees with the planned close`, after);
  }
}

function confirmReplacement(api, close) {
  if (close.rule !== "replaced-original") return;
  confirmSplits(api, close);
  for (const delivery of close.roots) confirmRoot(api, close.issue, delivery);
}

function writeClose({ steps, ...api }, close) {
  const before = readState(api, close.issue, { bodyOnly: close.bodyOnly });
  confirmReplacement(api, close);
  steps.push({ issue: close.issue, step: "read" });
  requireWritable(before, close);
  if (before.evidenceComments === 0) {
    postComment(api, close.issue, close.comment);
    steps.push({ issue: close.issue, step: "comment" });
  }
  if (before.state !== "closed") {
    if (close.bodyOnly) {
      const verified = readState(api, close.issue, { bodyOnly: close.bodyOnly, requireRecord: true });
      if (verified.state !== "open")
        throw new ClosureStop(`issue #${close.issue} state changed before close`, verified);
    }
    closeIssue(api, close.issue, close.stateReason);
    steps.push({ issue: close.issue, step: "close" });
  }
  const after = readState(api, close.issue, { bodyOnly: close.bodyOnly, requireRecord: Boolean(close.bodyOnly) });
  steps.push({ issue: close.issue, step: "readback" });
  requireClosedAsPlanned(after, close);
}

function confirmBodyOnlyClosed(api, close) {
  const state = readState(api, close.issue, { bodyOnly: close.bodyOnly, requireRecord: true });
  requireClosedAsPlanned(state, close);
}

export { confirmBodyOnlyClosed, writeClose };

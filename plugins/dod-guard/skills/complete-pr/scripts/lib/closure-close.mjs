// Closes one planned issue: comment, close, readback. A replaced original also
// re-reads every root first, so the close never rests on the snapshot alone.

import { parseBodyOnly, proofError, sameRecord } from "./closure-body-proof.mjs";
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

function recordChanged(bodyOnly, comments, requireRecord) {
  const existing = parseBodyOnly(comments);
  const ordinary = parseCompletionRecord(comments);
  if (existing.error || (existing.record && !sameRecord(existing.record, bodyOnly))) return true;
  if (!existing.record && (requireRecord || recordComments(comments, "closure").length > 0)) return true;
  return ordinary.error || ordinary.record;
}

function requireBodyOnly(api, { number, bodyOnly }, { issue, comments }, requireRecord = false) {
  const error = proofError(bodyOnly, { repository: api.repository, number, issue });
  const relationChanged = issue?.sub_issues_summary?.total !== 0 || issue?.issue_dependencies_summary?.blocked_by !== 0;
  if (error || relationChanged || recordChanged(bodyOnly, comments, requireRecord)) {
    throw new ClosureStop(
      `issue #${number} no longer verifies body-only acceptance (${error ?? "evidence record changed"})`,
      { issue: number },
    );
  }
}

function readState(api, number, bodyOnly = null, requireRecord = false) {
  const issue = readIssue(api, number);
  const comments = readComments(api, number);
  if (bodyOnly) requireBodyOnly(api, { number, bodyOnly }, { issue, comments }, requireRecord);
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

function writeClose({ steps, ...api }, close) {
  const before = readState(api, close.issue, close.bodyOnly);
  if (close.rule === "replaced-original") {
    confirmSplits(api, close);
    for (const delivery of close.roots) {
      confirmRoot(api, close.issue, delivery);
    }
  }
  steps.push({ issue: close.issue, step: "read" });
  requireWritable(before, close);
  if (before.evidenceComments === 0) {
    postComment(api, close.issue, close.comment);
    steps.push({ issue: close.issue, step: "comment" });
  }
  if (before.state !== "closed") {
    if (close.bodyOnly) {
      const verified = readState(api, close.issue, close.bodyOnly, true);
      if (verified.state !== "open")
        throw new ClosureStop(`issue #${close.issue} state changed before close`, verified);
    }
    closeIssue(api, close.issue, close.stateReason);
    steps.push({ issue: close.issue, step: "close" });
  }
  const after = readState(api, close.issue, close.bodyOnly, Boolean(close.bodyOnly));
  steps.push({ issue: close.issue, step: "readback" });
  requireClosedAsPlanned(after, close);
}

function confirmBodyOnlyClosed(api, close) {
  const state = readState(api, close.issue, close.bodyOnly, true);
  requireClosedAsPlanned(state, close);
}

export { confirmBodyOnlyClosed, writeClose };

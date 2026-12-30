// Live issue and record verification for explicitly reviewed body-only closure.
import { snapshotBodyOnlyError } from "./closure-body-only.mjs";
import { isOpen } from "./closure-delivery.mjs";
import { parseBodyOnly, proofError, sameRecord } from "./closure-body-proof.mjs";
import { parseCompletionRecord, recordComments } from "./closure-records.mjs";
import { ClosureStop } from "./closure-stop.mjs";

function recordChanged(bodyOnly, comments, requireRecord) {
  const existing = parseBodyOnly(comments);
  const ordinary = parseCompletionRecord(comments);
  if (existing.error || (existing.record && !sameRecord(existing.record, bodyOnly))) return true;
  if (!existing.record && (requireRecord || recordComments(comments, "closure").length > 0)) return true;
  return ordinary.error || ordinary.record;
}

function requireBodyOnly(api, { number, bodyOnly, requireRecord = false }, { issue, comments }) {
  const error = proofError(bodyOnly, { repository: api.repository, number, issue });
  const relationChanged = issue?.sub_issues_summary?.total !== 0 || issue?.issue_dependencies_summary?.blocked_by !== 0;
  if (error || relationChanged || recordChanged(bodyOnly, comments, requireRecord)) {
    throw new ClosureStop(
      `issue #${number} no longer verifies body-only acceptance (${error ?? "evidence record changed"})`,
      { issue: number },
    );
  }
}

function bodyOnlyEvidence(context, number, { issue, record }) {
  const error = snapshotBodyOnlyError(context, number, record);
  return error || issue.state_reason !== "completed" || isOpen(issue)
    ? { verified: false, missing: [error ?? "body-only issue is not closed as completed"] }
    : { verified: true };
}

export { bodyOnlyEvidence, requireBodyOnly };

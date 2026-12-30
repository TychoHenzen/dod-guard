// Project Done repairs for closed issues the plan does not close. Each repair is a
// planned Status write only; closure-apply.mjs performs it.

import { issueFor, itemFor, itemStatus, statusUnreadable } from "../../../../lib/closure-index.mjs";
import { parseBodyOnly } from "./closure-body-proof.mjs";
import { isOpen } from "./closure-delivery.mjs";
import { closureEvidence, recordGroup } from "./closure-evidence.mjs";
import { admitWrite, planned } from "./closure-holds.mjs";
import { parseCompletionRecord, recordComments } from "./closure-records.mjs";

function closedUnplanned(context, number) {
  const issue = issueFor(context.index, number);
  return issue && !isOpen(issue) && !planned(context, number) ? issue : null;
}

// A repair needs a closed, unplanned issue whose Project item is readable and not Done.
function repairTarget(context, number) {
  const issue = closedUnplanned(context, number);
  const item = itemFor(context.index, number);
  if (!(issue && item?.id) || statusUnreadable(item)) return null;
  const status = itemStatus(item);
  return status === "Done" ? null : { issue, item, status };
}

function helperMadeVerifiedClose(context, number, issue) {
  if (recordComments(issue.comments, "closure").length !== 1) return false;
  return closureEvidence(context, number).verified;
}

// The delivery record's group is judged as if Done were written, because the missing Done is
// the one defect this repair exists to fix.
function recordedDeliveryAwaitsDone(context, number) {
  const { record } = parseCompletionRecord(issueFor(context.index, number)?.comments);
  return Boolean(record) && context.deliveryOnceDone(recordGroup(context, number, record)).status === "verified";
}

// Why a closed issue may be set Done. A not_planned close owes no delivery, so it reads Done
// whoever closed it. A completed close needs evidence this run can verify: a closure comment
// this helper posted, or the issue's own completion record with its delivery verified.
function repairKind(context, number, issue) {
  const bodyOnly = parseBodyOnly(issue.comments);
  if (bodyOnly.error) return null;
  if (bodyOnly.record) {
    return helperMadeVerifiedClose(context, number, issue)
      ? { stateReason: "completed", bodyOnly: bodyOnly.record }
      : null;
  }
  return ordinaryRepairKind(context, number, issue);
}

function ordinaryRepairKind(context, number, issue) {
  if (issue.state_reason === "not_planned") return { stateReason: "not_planned" };
  if (helperMadeVerifiedClose(context, number, issue)) return {};
  if (issue.state_reason === "completed" && recordedDeliveryAwaitsDone(context, number)) {
    return { stateReason: "completed" };
  }
  return null;
}

function statusRepairs(context) {
  const repairs = [];
  for (const number of context.index.order) {
    const target = repairTarget(context, number);
    const kind = target && repairKind(context, number, target.issue);
    if (kind && admitWrite(context, number, "Project Done repair refused: issue is held")) {
      repairs.push({ issue: number, itemId: target.item.id, status: target.status, ...kind });
    }
  }
  return repairs;
}

export { statusRepairs };

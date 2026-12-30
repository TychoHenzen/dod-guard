// Plans explicit reviewed body-only work; no inference from an empty branch or chore alone.
import {
  childNumbers,
  fieldValue,
  issueFor,
  itemFor,
  itemStatus,
  parentNumberOf,
} from "../../../../lib/closure-index.mjs";
import { parseBodyOnly, proofError, renderBodyOnly, sameRecord } from "./closure-body-proof.mjs";
import { parseCompletionRecord, recordComments } from "./closure-records.mjs";

function topologyError(context, number) {
  const item = itemFor(context.index, number);
  const pulls = fieldValue(item, "Linked pull requests");
  if (!(item?.id && Array.isArray(pulls)) || pulls.length) {
    return "body-only closure requires one readable Project item and no linked pull requests";
  }
  const leaf = childNumbers(context.index, number)?.length === 0 && parentNumberOf(context.index, number) === null;
  if (!leaf || context.rootsOf(number).length || context.roots.has(number)) {
    return "body-only closure requires a standalone leaf with no supersedes relationship";
  }
  return null;
}

function snapshotBodyOnlyError(context, number, record) {
  const issue = issueFor(context.index, number);
  const proof = proofError(record, { repository: context.index.repository, number, issue });
  if (proof) return proof;
  const topology = topologyError(context, number);
  if (topology) return topology;
  if (!Array.isArray(issue.blockedBy) || issue.blockedBy.length) {
    return "body-only closure requires a readable empty blocker list";
  }
  const ordinary = parseCompletionRecord(issue.comments);
  if (ordinary.error || ordinary.record) return "body-only closure conflicts with ordinary completion evidence";
  return null;
}

function bodyOnlyClose(context, record) {
  const number = record?.issue;
  if (!Number.isInteger(number) || number <= 0) throw new Error("body-only evidence needs a positive issue number");
  const error = snapshotBodyOnlyError(context, number, record);
  if (error) return { error, number };
  const issue = issueFor(context.index, number);
  const existing = parseBodyOnly(issue.comments);
  if (existing.error || (existing.record && !sameRecord(existing.record, record))) {
    return { error: "body-only closure evidence changed", number };
  }
  if (recordComments(issue.comments, "closure").length && !existing.record) {
    return { error: "another closure record already exists", number };
  }
  if (issue.state === "closed") {
    return issue.state_reason === "completed" && existing.record
      ? { number }
      : { error: "issue was closed outside this body-only completion", number };
  }
  if (issue.state !== "open" || itemStatus(itemFor(context.index, number)) !== "In Progress") {
    return { error: "body-only completion requires an open In Progress issue", number };
  }
  return {
    number,
    close: {
      issue: number,
      itemId: itemFor(context.index, number).id,
      stateReason: "completed",
      rule: "body-only",
      bodyOnly: record,
      comment: renderBodyOnly(record),
    },
  };
}

export { bodyOnlyClose, snapshotBodyOnlyError };

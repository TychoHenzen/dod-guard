// Body-only closure record serialization and validation; no provider writes.
import { recordPrefix } from "../../../../lib/comment-record.mjs";
import { jsonBlock } from "../../../../lib/record-readers.mjs";
import { parseCompletionRecord, RECORD_KINDS, recordComments } from "./closure-records.mjs";

const MARKER = "<!-- dod-guard-body-only-closure -->";
const PREFIX = `${recordPrefix(RECORD_KINDS.closure)}\n\n${MARKER}`;

function hasExactPrefix(comment) {
  return String(comment.body).replace(/\r\n/g, "\n").startsWith(`${PREFIX}\n`);
}

function parseBodyOnly(comments) {
  const closures = recordComments(comments, "closure");
  const marked = closures.filter((comment) => String(comment.body).includes(MARKER));
  if (!marked.length) return { record: null };
  if (closures.length !== 1 || !hasExactPrefix(marked[0])) {
    return { error: "ambiguous body-only closure record" };
  }
  return parseBlock(marked[0]);
}

function parseBlock(comment) {
  const block = jsonBlock(comment.body);
  if (block.error || block.value?.kind !== "body-only") {
    return { error: `body-only closure record ${block.error ?? "has wrong kind"}` };
  }
  return { record: block.value };
}

function renderBodyOnly(record) {
  return `${PREFIX}\n\n\`\`\`json\n${JSON.stringify(record, null, 2)}\n\`\`\``;
}

function sameRecord(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function readClosureRecords(comments) {
  const ordinary = parseCompletionRecord(comments);
  if (ordinary.error) return { error: ordinary.error };
  const bodyOnly = parseBodyOnly(comments);
  if (bodyOnly.error) return { error: bodyOnly.error };
  if (ordinary.record && bodyOnly.record) return { error: "conflicting ordinary and body-only completion records" };
  return { ordinary: ordinary.record, bodyOnly: bodyOnly.record };
}

function existingRecordError(issue, record, existing) {
  if (existing.error || (existing.record && !sameRecord(existing.record, record))) {
    return "body-only closure evidence changed";
  }
  if (recordComments(issue.comments, "closure").length && !existing.record) {
    return "another closure record already exists";
  }
  return null;
}

function hasClosureEvidence(issue) {
  return recordComments(issue?.comments, "closure").length > 0;
}

export { existingRecordError, hasClosureEvidence, parseBodyOnly, readClosureRecords, renderBodyOnly, sameRecord };

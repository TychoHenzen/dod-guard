// Body-only acceptance proof and persisted closure record; no provider writes.
import { createHash } from "node:crypto";
import { acceptanceCriteria, markedLines, sectionBounds } from "../../../../lib/acceptance-criteria.mjs";
import { recordRepository } from "../../../../lib/closure-index.mjs";
import { recordPrefix } from "../../../../lib/comment-record.mjs";
import { jsonBlock } from "../../../../lib/record-readers.mjs";
import { RECORD_KINDS, recordComments } from "./closure-records.mjs";

const MARKER = "<!-- dod-guard-body-only-closure -->";
const PREFIX = `${recordPrefix(RECORD_KINDS.closure)}\n\n${MARKER}`;
const bodyHash = (body) => createHash("sha256").update(body, "utf8").digest("hex");
const text = (value) => typeof value === "string" && value.trim().length > 0;

function contentOutsideCriteria(body) {
  const marked = markedLines(body);
  const bounds = sectionBounds(marked, "Acceptance criteria");
  if (!bounds) return "";
  return marked
    .filter((_, index) => index < bounds.start || index >= bounds.end)
    .map((line) => line.text)
    .join("\n");
}

function exactExcerpt(value, content) {
  return text(value) && value.trim().length >= 16 && content.includes(value);
}

function rowMatches(row, criterion, content) {
  const excerpts = Array.isArray(row?.excerpts) && row.excerpts.length > 0;
  return (
    row?.criterion === criterion.text &&
    text(row.reason) &&
    excerpts &&
    row.excerpts.every((excerpt) => exactExcerpt(excerpt, content))
  );
}

function matchesIdentity(record, repository, number) {
  return record?.kind === "body-only" && record.repository === repository && record.issue === number;
}

function identityError(record, { repository, number, issue }) {
  if (!matchesIdentity(record, repository, number)) {
    return "body-only evidence identity mismatch";
  }
  const sameIssue = issue?.number === number && recordRepository(issue)?.toLowerCase() === repository.toLowerCase();
  if (!sameIssue || issue.pull_request) return "issue readback identity mismatch";
  return null;
}

function coversCriteria(record, criteria) {
  return Boolean(criteria.length && Array.isArray(record.criteria) && record.criteria.length === criteria.length);
}

function criteriaError(record, body) {
  const criteria = acceptanceCriteria(body);
  const content = contentOutsideCriteria(body);
  if (!exactExcerpt(record.scopeExcerpt, content))
    return "body-only scope excerpt not found outside the acceptance checklist";
  if (!coversCriteria(record, criteria)) {
    return "body-only evidence does not cover every acceptance criterion";
  }
  return criteria.every((criterion, index) => rowMatches(record.criteria[index], criterion, content))
    ? null
    : "body-only acceptance evidence is missing or changed";
}

function proofError(record, { repository, number, issue }) {
  const identity = identityError(record, { repository, number, issue });
  if (identity) return identity;
  if (typeof issue.body !== "string" || bodyHash(issue.body) !== record.bodySha256) {
    return "issue body changed since body-only acceptance was verified";
  }
  if (!/^<!-- archon:spec kind=chore -->\s*$/m.test(issue.body)) return "issue is not a recorded chore";
  return criteriaError(record, issue.body);
}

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

export { bodyHash, parseBodyOnly, proofError, renderBodyOnly, sameRecord };

// The one definition of what makes an issue comment a record. Closure records, the parked record, and the
// refine request all render a heading, a blank line, and a marker line, so each reads a comment through this
// module. The parked record and the refine request also read their trusted records here.
import { lines } from "./acceptance-criteria.mjs";
import { isTrustedAuthor } from "./comment-rules.mjs";

const NOT_STATED = "not stated";

function recordPrefix({ heading, marker }) {
  return `${heading}\n\n${marker}`;
}

// A comment is a record only when its body, with CRLF normalized to LF first, begins with the heading line,
// a blank line, and the marker line, followed by a line break or the end of the body: the shape the
// renderers write. A comment that quotes a marker anywhere else (a handoff, a review) is not a record, so
// no caller edits, counts, or parses it.
function isRecordComment(comment, kind) {
  const prefix = recordPrefix(kind);
  const body = lines(comment?.body);
  if (!body.startsWith(prefix)) return false;
  const rest = body.slice(prefix.length);
  return rest === "" || rest.startsWith("\n");
}

// A stranger's comment never steers the queue, so only a trusted author's comment is read as a record.
function trustedRecords(comments, kind) {
  return (Array.isArray(comments) ? comments : [])
    .filter((comment) => isTrustedAuthor(comment) && isRecordComment(comment, kind))
    .map((comment) => ({ commentId: comment.id ?? null, body: lines(comment.body) }));
}

// A damaged record still counts: a missing field reads as not stated instead of dropping the record.
function recordField(body, pattern) {
  return pattern.exec(body)?.[1].trim() || NOT_STATED;
}

export { isRecordComment, recordField, recordPrefix, trustedRecords };

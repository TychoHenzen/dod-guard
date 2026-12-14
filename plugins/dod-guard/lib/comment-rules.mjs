// The rules for reading an issue comment that every comment reader shares, so a rule is stated once: whose
// comment counts, how a comment's first line is read, and the heading a handoff comment carries. Pure; no
// file or network access.

const HANDOFF_HEADING = "## Implementation handoff";
const LINE_BREAK = /\r?\n/;
// Only a comment by someone with write-level standing on the repository can steer the queue, so a stranger's
// comment never does. A comment that does not state its author association is not trusted.
const TRUSTED_AUTHORS = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);

function isTrustedAuthor(comment) {
  return TRUSTED_AUTHORS.has(comment?.author_association);
}

function isBy(comment, login) {
  return String(comment.user?.login).toLowerCase() === login.toLowerCase();
}

// A comment's body from its first written character, which is where its heading is read.
function headedBody(comment) {
  return String(comment?.body ?? "").trimStart();
}

function firstLine(comment) {
  return headedBody(comment).split(LINE_BREAK, 1)[0].trimEnd();
}

function isHandoff(comment) {
  return firstLine(comment) === HANDOFF_HEADING;
}

export { firstLine, HANDOFF_HEADING, headedBody, isBy, isHandoff, isTrustedAuthor };

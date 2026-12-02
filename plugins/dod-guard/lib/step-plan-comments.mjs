// The step plan comments of an issue, read one way for every next-ticket script; pure, no file or network access.
import { headingTask } from "./step-plan-parse.mjs";

const TRUSTED = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);
const LINE_BREAK = /\r?\n/;

// A comment's body from its first written character, which is where its heading is read.
function headedBody(comment) {
  return String(comment?.body ?? "").trimStart();
}

function firstLine(comment) {
  return headedBody(comment).split(LINE_BREAK, 1)[0].trimEnd();
}

function isBy(comment, login) {
  return String(comment.user?.login).toLowerCase() === login.toLowerCase();
}

// The task id the plan parser reads from the comment's heading, or "" when the comment has no such heading.
function taskOf(comment) {
  return headingTask(firstLine(comment));
}

// The step plan rule of standards/project-workflow.md: the heading, and the authenticated user or a trusted role.
function isPlan(comment, login) {
  const trusted = isBy(comment, login) || TRUSTED.has(comment.author_association);
  return taskOf(comment) !== "" && trusted;
}

// Every comment the step plan rule accepts, in the order given.
function acceptedPlans(comments, login) {
  return comments.filter((comment) => isPlan(comment, login));
}

function postedAt(comment) {
  return Date.parse(comment.created_at);
}

function latest(comments) {
  return comments.reduce(
    (best, next) => (best === undefined || postedAt(next) > postedAt(best) ? next : best),
    undefined,
  );
}

export { acceptedPlans, firstLine, headedBody, isBy, latest, postedAt, taskOf };

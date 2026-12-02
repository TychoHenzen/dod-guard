// The step plan comments of an issue, read one way for every next-ticket script; pure, no file or network access.
const PLAN_PREFIX = "## Step plan:";
const TRUSTED = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);
const LINE_BREAK = /\r?\n/;

function firstLine(comment) {
  return String(comment?.body ?? "")
    .trimStart()
    .split(LINE_BREAK, 1)[0]
    .trimEnd();
}

function isBy(comment, login) {
  return String(comment.user?.login).toLowerCase() === login.toLowerCase();
}

// The step plan rule of standards/project-workflow.md: the heading, and the authenticated user or a trusted role.
function isPlan(comment, login) {
  const trusted = isBy(comment, login) || TRUSTED.has(comment.author_association);
  return firstLine(comment).startsWith(PLAN_PREFIX) && trusted;
}

// Every comment the step plan rule accepts, in the order given.
function acceptedPlans(comments, login) {
  return comments.filter((comment) => isPlan(comment, login));
}

function taskOf(comment) {
  return firstLine(comment).slice(PLAN_PREFIX.length).trim();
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

export { acceptedPlans, firstLine, isBy, latest, postedAt, taskOf };

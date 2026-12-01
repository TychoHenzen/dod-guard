// The flags refine-request.mjs accepts, checked before any GitHub call, so a bad run exits 2 and writes nothing.

const ACTIONS = ["list", "request", "clear"];
const REPOSITORY = /^[\w.-]+\/[\w.-]+$/u;
const POSITIVE_NUMBER = /^[1-9]\d*$/u;
const LINE_BREAK = /[\r\n]/u;

const isReason = (value) => {
  const text = value ?? "";
  // A bare --reason parses as the string "true", which names no reason.
  return text.trim() !== "" && text !== "true" && !LINE_BREAK.test(text);
};

// A missing list splits into one empty part, which fails the number check.
const isCommentList = (value) => (value ?? "").split(",").every((part) => POSITIVE_NUMBER.test(part));

const usageProblem = (args) => {
  if (!args) {
    return "arguments must be flags only";
  }
  if (!ACTIONS.includes(args.action)) {
    return "--action must be list, request or clear";
  }
  if (!REPOSITORY.test(args.repository ?? "")) {
    return "--repository must be owner/name";
  }
  if (!POSITIVE_NUMBER.test(args.issue ?? "")) {
    return "--issue must be a positive issue number";
  }
  if (args.action === "request" && !isReason(args.reason)) {
    return "--reason must be one nonblank line";
  }
  if (args.action === "clear" && !isCommentList(args.comments)) {
    return "--comments must be comment ids separated by commas";
  }
  return null;
};

const optionsOf = (args) => ({
  action: args.action,
  repository: args.repository,
  issue: Number(args.issue),
  reason: args.reason,
  comments: (args.comments?.split(",") ?? []).map(Number),
});

export { optionsOf, usageProblem };

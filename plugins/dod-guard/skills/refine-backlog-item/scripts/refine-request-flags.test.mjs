import assert from "node:assert/strict";
import { test } from "node:test";
import { optionsOf, usageProblem } from "./refine-request-flags.mjs";

const base = { action: "list", repository: "a/b", issue: "5" };

test("usageProblem names the first missing or malformed flag", () => {
  assert.equal(usageProblem(base), null);
  assert.equal(usageProblem(null), "arguments must be flags only");
  assert.equal(usageProblem({ ...base, action: "park" }), "--action must be list, request or clear");
  assert.equal(usageProblem({ ...base, repository: "ab" }), "--repository must be owner/name");
  assert.equal(usageProblem({ ...base, issue: "0" }), "--issue must be a positive issue number");

  const reasonProblem = "--reason must be one nonblank line";
  assert.equal(usageProblem({ ...base, action: "request" }), reasonProblem);
  assert.equal(usageProblem({ ...base, action: "request", reason: "two\nlines" }), reasonProblem);
  assert.equal(usageProblem({ ...base, action: "request", reason: "true" }), reasonProblem);
  assert.equal(usageProblem({ ...base, action: "request", reason: "re-read scope" }), null);

  const commentsProblem = "--comments must be comment ids separated by commas";
  assert.equal(usageProblem({ ...base, action: "clear" }), commentsProblem);
  assert.equal(usageProblem({ ...base, action: "clear", comments: "77,x" }), commentsProblem);
  assert.equal(usageProblem({ ...base, action: "clear", comments: "77,78" }), null);
});

test("optionsOf turns the flags into numbers", () => {
  assert.deepEqual(optionsOf({ ...base, action: "clear", comments: "77,78" }), {
    action: "clear",
    repository: "a/b",
    issue: 5,
    reason: undefined,
    comments: [77, 78],
  });
  assert.deepEqual(optionsOf(base).comments, []);
});

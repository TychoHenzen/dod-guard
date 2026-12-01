// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { scannerReview } from "./scanner-review.test-support.mjs";

const REMOVED = "plugins/dod-guard/skills/review-pr/scripts/lib/removed-only.mjs";
const ADDED = "plugins/dod-guard/skills/review-pr/scripts/lib/added-lines.mjs";
const keep = (ids) => ({ ids, status: "KEEP" });

// A whole-file rule reports a touched file's findings on lines the PR left alone.
// Those are notes: nine of fourteen threads in late November 2026 were such
// findings, which pushed the reviewers' defects out of the five-thread cap.
test("a high scanner finding on a file the PR only trims is a minor note, not a thread", () => {
  const violations = [
    { file: REMOVED, line: 600, rule: "file-length", severity: "high", message: "file is 600 lines" },
    { file: ADDED, line: 10, rule: "line-length", severity: "medium", message: "line is 85 chars" },
  ];
  const files = [ADDED, REMOVED];
  const { payload, counts, recommendation } = scannerReview({
    files,
    line: 10,
    violations,
    rule: keep,
    removed: [REMOVED],
  });
  assert.equal(recommendation, "APPROVE");
  assert.deepEqual(counts, { BLOCKER: 0, MAJOR: 0, MINOR: 2 });
  assert.deepEqual(payload.comments, []);
  assert.match(payload.body, /- `[^`]*removed-only\.mjs:600` 1 quality-guard finding: `file-length` x1/);
});

test("a high scanner finding on an added line takes the thread on that line, and one off it does not", () => {
  const violations = [
    { file: REMOVED, line: 600, rule: "file-length", severity: "high", message: "file is 600 lines" },
    { file: ADDED, line: 5, rule: "else-branch", severity: "high", message: "run() has 1 if/else branch" },
    { file: ADDED, line: 10, rule: "complexity", severity: "high", message: "run() cyclomatic complexity 14" },
  ];
  const files = [ADDED, REMOVED];
  const { payload, counts } = scannerReview({ files, line: 10, violations, rule: keep, removed: [REMOVED] });
  assert.deepEqual(counts, { BLOCKER: 0, MAJOR: 1, MINOR: 1 });
  assert.deepEqual(
    payload.comments.map((comment) => [comment.path, comment.line, comment.side]),
    [[ADDED, 10, "RIGHT"]],
  );
  assert.match(payload.comments[0].body, /^\*\*MAJOR\*\* quality-guard structural findings \(2\)/);
  assert.doesNotMatch(payload.comments[0].body, /Cited location/);
});

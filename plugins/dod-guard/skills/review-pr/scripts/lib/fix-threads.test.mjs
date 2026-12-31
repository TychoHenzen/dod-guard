import assert from "node:assert/strict";
import test from "node:test";
import { findingsFixture, judgment } from "./review-pr.test-support.mjs";

const { FIX, SUB_SLOT, review } = findingsFixture;
const numbered = (count, overrides) =>
  Array.from({ length: count }, (_, index) =>
    judgment(FIX, { problem: `Problem ${index + 1}`, rootCause: `cause ${index + 1}`, ...overrides }),
  );
const threadProblems = (payload) => payload.comments.map((comment) => comment.body.split("\n")[0]);

test("all ten original #346 findings receive distinct threads, including seven minor", () => {
  const findings = [...numbered(3, {}), ...numbered(7, { severity: "MINOR" })];
  const { payload, recommendation, counts, deferred } = review([{ reviewer: "review-pr-design", findings }]);
  assert.equal(recommendation, "REQUEST_CHANGES");
  assert.deepEqual(counts, { BLOCKER: 0, MAJOR: 3, MINOR: 7 });
  assert.equal(deferred, 0);
  assert.equal(payload.comments.length, 10);
  assert.match(payload.body, /all-findings=10/);
  assert.doesNotMatch(payload.body, /Minor notes|Deferred findings/);
  payload.comments.forEach((comment, index) => assert.match(comment.body, new RegExp(`finding=${index + 1} head=`)));
});

test("more than fifteen findings are all actionable, without body truncation", () => {
  const { payload, deferred } = review([{ reviewer: "review-pr-design", findings: numbered(21, {}) }]);
  assert.equal(payload.comments.length, 21);
  assert.equal(deferred, 0);
  assert.match(payload.body, /Threads to fix: 21\./);
  assert.deepEqual(
    threadProblems(payload),
    Array.from({ length: 21 }, (_, index) => `**MAJOR** Problem ${index + 1}`),
  );
});

test("every blocker and major remains a thread when there are more than five blockers", () => {
  const blockers = numbered(6, { severity: "BLOCKER" });
  const results = [{ reviewer: "review-pr-design", findings: [...blockers, judgment(FIX, { problem: "Late major" })] }];
  const { payload, recommendation } = review(results);
  assert.equal(recommendation, "BLOCK");
  assert.equal(payload.comments.length, 7);
  assert.ok(
    threadProblems(payload)
      .slice(0, 6)
      .every((line) => line.startsWith("**BLOCKER**")),
  );
  assert.equal(threadProblems(payload).at(-1), "**MAJOR** Late major");
});

test("a blocker outranks a major, and a feature finding outranks a hygiene one without excluding any", () => {
  const hygiene = numbered(5, { slot: SUB_SLOT });
  const results = [
    { reviewer: "review-pr-hygiene", findings: hygiene },
    { reviewer: "review-pr-design", findings: [judgment(FIX, { severity: "BLOCKER", problem: "Data loss" })] },
    { reviewer: "review-pr-feature", findings: [judgment(FIX, { problem: "AC 2 is missing", rootCause: "x" })] },
  ];
  const { payload } = review(results);
  assert.deepEqual(threadProblems(payload), [
    "**BLOCKER** Data loss",
    "**MAJOR** AC 2 is missing",
    ...[1, 2, 3, 4, 5].map((n) => `**MAJOR** Problem ${n}`),
  ]);
});

test("a judged major outranks a scanner major, but the scanner still gets its thread", () => {
  const scan = {
    violations: [{ file: FIX, line: 72, rule: "line-length", severity: "high", message: "line is 132 chars" }],
  };
  const { payload, deferred } = review([{ reviewer: "review-pr-design", findings: numbered(5, {}) }], { scan });
  assert.equal(deferred, 0);
  assert.equal(payload.comments.length, 6);
  assert.match(payload.comments.at(-1).body, /quality-guard structural findings/);
});

test("over 100 original threads remain present for paginated readback", () => {
  const { payload } = review([{ reviewer: "review-pr-design", findings: numbered(101, {}) }]);
  assert.equal(payload.comments.length, 101);
  assert.match(payload.body, /all-findings=101/);
});

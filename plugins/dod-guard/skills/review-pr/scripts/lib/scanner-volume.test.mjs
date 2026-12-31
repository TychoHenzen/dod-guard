import assert from "node:assert/strict";
import test from "node:test";
import { CAPS } from "../../../../lib/github-text.mjs";
import { scannerReview } from "./scanner-review.test-support.mjs";

const RULES = ["function-length", "complexity", "duplicate-block", "dead-export"];
const keep = (ids) => ({ ids, status: "KEEP" });

function synthetic({ fileCount, perFile, high = true }) {
  const files = Array.from({ length: fileCount }, (_, index) => `tests/volume/case-${index}.test.mjs`);
  const violations = files.flatMap((file, fileIndex) =>
    Array.from({ length: perFile }, (_, index) => ({
      file,
      line: 10 + index,
      rule: RULES[(fileIndex + index) % RULES.length],
      severity: high && index % 4 === 0 ? "high" : "medium",
      message: `case${fileIndex}_${index}() is too long to read in one pass, split it into named steps`,
    })),
  );
  return { files, violations };
}

function build(options) {
  const { files, violations } = synthetic(options);
  return scannerReview({ files, line: 10, violations, rule: keep });
}

function assertWithinCaps(review) {
  const { body, comments } = review.payload;
  assert.ok(body.length <= CAPS.reviewBody, `body is ${body.length} characters`);
  for (const comment of comments) {
    assert.ok(comment.body.length <= CAPS.reviewComment, `comment is ${comment.body.length} characters`);
  }
}

test("many scanner violations are split into complete bounded threads", () => {
  const review = build({ fileCount: 8, perFile: 25 });
  assertWithinCaps(review);
  assert.equal(review.payload.comments.length, 40);
  assert.equal(review.deferred, 0);
  const bullets = review.payload.comments.flatMap((comment) =>
    comment.body.split("\n").filter((line) => line.startsWith("- `")),
  );
  assert.equal(bullets.length, 200);
  assert.ok(review.payload.comments.every((comment) => !comment.body.includes("...and")));
});

test("more than fifteen flagged files all receive their original minor threads", () => {
  const review = build({ fileCount: 25, perFile: 3, high: false });
  assertWithinCaps(review);
  assert.equal(review.payload.comments.length, 25);
  assert.match(review.payload.body, /all-findings=25/);
});

test("a plan with many long questions leaves the body the same size", () => {
  const { files, violations } = synthetic({ fileCount: 80, perFile: 3 });
  const ask = (file) => `Do the scanner violations listed for ${file} show at the reviewed head? ${"x".repeat(200)}`;
  const long = scannerReview({ files, line: 10, violations, rule: keep, ask });
  const short = scannerReview({ files, line: 10, violations, rule: keep });
  assertWithinCaps(long);
  assert.equal(long.payload.comments.length, 80);
  assert.equal(long.payload.body, short.payload.body);
});

test("over 100 scanner threads remain available for complete paginated remediation", () => {
  const large = build({ fileCount: 8, perFile: 100 });
  assertWithinCaps(large);
  assert.equal(large.payload.comments.length, 160);
  assert.equal(
    large.payload.comments.flatMap((c) => c.body.split("\n").filter((line) => line.startsWith("- `"))).length,
    800,
  );
  assert.equal(build({ fileCount: 101, perFile: 3, high: false }).payload.comments.length, 101);
});

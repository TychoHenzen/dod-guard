import assert from "node:assert/strict";
import test from "node:test";
import { reviewCoverage, verifyReviewCoverage } from "./review-coverage.mjs";
import { findingMarker } from "./visible-ids.mjs";

const HEAD = "f15c17c76284daab8892d35d6b48565e493d3a77";
const ID = 6_567_927_430;
const marker = `<!-- dod-guard:review-pr head=${HEAD} recommendation=REQUEST_CHANGES -->`;
const review = (body) => ({ id: ID, commit_id: HEAD, body: `${marker}\n${body}` });
const counts = "Findings: 0 BLOCKER, 3 MAJOR, 7 MINOR. Threads to fix: 10.";
const completeReview = review(`<!-- dod-guard:review-pr all-findings=10 -->\n${counts}`);
const root = (ordinal, id = ordinal) => ({
  id,
  pull_request_review_id: ID,
  body: `**MINOR** original evidence\n\n${findingMarker(HEAD, ordinal)}\n\nGH-${id}`,
});
const roots = Array.from({ length: 10 }, (_, index) => root(index + 1));

test("the #346 original 3 major and 7 minor findings cannot be considered complete with 3 threads", () => {
  const legacy = review("Findings: 0 BLOCKER, 3 MAJOR, 7 MINOR. Threads to fix: 3.\n### Minor notes");
  assert.match(reviewCoverage([legacy]).reason, /unthreaded original findings/);
  const fullyThreaded = reviewCoverage([review("Findings: 0 BLOCKER, 3 MAJOR, 0 MINOR. Threads to fix: 3.")]);
  assert.equal(fullyThreaded.state, "verify-legacy");
  assert.equal(verifyReviewCoverage(fullyThreaded, roots.slice(0, 3)).state, "legacy");
  assert.equal(verifyReviewCoverage(fullyThreaded, roots.slice(0, 2)).state, "blocked");
  assert.equal(reviewCoverage([]).state, "none");
});

test("all ten numbered original root comments must be present and labelled", () => {
  const contract = reviewCoverage([completeReview]);
  assert.equal(contract.state, "verify");
  assert.equal(verifyReviewCoverage(contract, roots).state, "complete");
  assert.match(verifyReviewCoverage(contract, roots.slice(0, 3)).reason, /3 of 10/);
  assert.match(verifyReviewCoverage(contract, [...roots.slice(0, 9), root(9, 10)]).reason, /duplicate/);
  assert.match(verifyReviewCoverage(contract, [...roots, root(11)]).reason, /duplicate/);
  const unlabelled = { ...roots[0], body: findingMarker(HEAD, 1) };
  assert.match(verifyReviewCoverage(contract, [unlabelled, ...roots.slice(1)]).reason, /unlabelled/);
  const reply = { ...root(11), in_reply_to_id: 1 };
  assert.equal(verifyReviewCoverage(contract, [...roots, reply]).state, "complete");
});

test("inconsistent or repeated review markers fail closed without a second review", () => {
  assert.equal(reviewCoverage([completeReview, completeReview]).state, "blocked");
  assert.equal(reviewCoverage([review(`<!-- dod-guard:review-pr all-findings=3 -->\n${counts}`)]).state, "blocked");
  assert.equal(reviewCoverage([review(`<!-- dod-guard:review-pr all-findings=bad -->\n${counts}`)]).state, "blocked");
});

test("duplicate or malformed Findings count lines cannot declare complete original coverage", () => {
  const all = "<!-- dod-guard:review-pr all-findings=10 -->";
  const conflicting = "Findings: 0 BLOCKER, 3 MAJOR, 8 MINOR. Threads to fix: 11.";
  assert.match(reviewCoverage([review(all + "\n" + counts + "\n" + conflicting)]).reason, /more than one/);
  assert.match(reviewCoverage([review(all + "\n" + counts + "\n" + counts)]).reason, /more than one/);
  assert.match(reviewCoverage([review(counts + "\n" + conflicting)]).reason, /more than one/);
  assert.match(reviewCoverage([review("Findings: malformed")]).reason, /malformed/);
  assert.equal(reviewCoverage([completeReview]).state, "verify");
  assert.equal(reviewCoverage([review("Legacy review with no declared counts")]).state, "legacy");
});

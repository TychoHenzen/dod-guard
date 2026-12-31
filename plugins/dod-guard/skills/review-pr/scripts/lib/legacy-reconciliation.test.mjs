import assert from "node:assert/strict";
import test from "node:test";
import { requireNoUnresolvedThreads } from "../../../complete-pr/scripts/lib/merge-gates.mjs";
import { planLegacyReconciliation } from "./legacy-reconciliation-plan.mjs";
import { reviewCoverage, verifyReviewCoverage } from "./review-coverage.mjs";
import { findingMarker } from "./visible-ids.mjs";

const HEAD = "f15c17c76284daab8892d35d6b48565e493d3a77";
const REVIEW_ID = 6_571_211_961;
const user = { id: 9157 };
const body = [
  `<!-- dod-guard:review-pr head=${HEAD} recommendation=REQUEST_CHANGES -->`,
  "Findings: 0 BLOCKER, 1 MAJOR, 1 MINOR. Threads to fix: 1.",
  "",
  "### Minor notes",
  "",
  "These do not block the merge and need no reply.",
  "- `a.js:12` A small omission.",
].join("\n");
const review = { id: REVIEW_ID, commit_id: HEAD, body, user };
const original = { path: "b.js", line: 2, body: "**MAJOR** Original issue" };
const archived = { commit_id: HEAD, body, comments: [original] };
const rebuilt = {
  commit_id: HEAD,
  comments: [
    { ...original, body: `${original.body}\n\n${findingMarker(HEAD, 1)}` },
    {
      path: "a.js",
      line: 12,
      body: `**MINOR** A small omission.\n\nEvidence: the exact archived review finding.\n\n${findingMarker(HEAD, 2)}`,
    },
  ],
};
const root = {
  ...original,
  id: 100,
  original_commit_id: HEAD,
  original_line: 2,
  user,
  pull_request_review_id: REVIEW_ID,
  body: `${original.body}\n\nGH-100`,
};
const contract = reviewCoverage([review]);
const plan = (roots = [root], old = archived, all = rebuilt) =>
  planLegacyReconciliation(contract, { review, roots, oldPayload: old, allPayload: all });
const post = plan().posts[0];
const attached = {
  ...post,
  id: 200,
  user,
  pull_request_review_id: 999,
  original_commit_id: HEAD,
  body: `${post.body}\n\nGH-200`,
};

test("recover the exact original omitted note using archive and provider roots without another formal review", () => {
  assert.equal(contract.state, "verify-legacy-reconciled");
  assert.equal(plan().state, "planned");
  assert.equal(plan().posts.length, 1);
  assert.equal(post.subject_type, "file");
  assert.equal(post.commit_id, HEAD);
  assert.equal(plan([root, attached]).posts.length, 0);
  assert.equal(plan([root, { ...attached, body: post.body }]).posts.length, 0);
  assert.equal(verifyReviewCoverage(contract, [root]).state, "blocked");
  assert.equal(verifyReviewCoverage(contract, [root, attached]).state, "complete");
});

test("fail closed on changed archive, absent finding, edited or duplicate roots, and wrong identities", () => {
  assert.equal(plan([root], { ...archived, body: body + "changed" }).state, "blocked");
  assert.equal(plan([root], archived, { ...rebuilt, comments: [rebuilt.comments[0]] }).state, "blocked");
  for (const changed of [
    { path: "c.js" },
    { original_commit_id: "0".repeat(40) },
    { user: { id: 99 } },
    { body: attached.body.replace("Evidence:", "Changed:") },
    { subject_type: "line" },
  ]) {
    assert.equal(plan([root, { ...attached, ...changed }]).state, "blocked");
    assert.equal(verifyReviewCoverage(contract, [root, { ...attached, ...changed }]).state, "blocked");
  }
  assert.equal(verifyReviewCoverage(contract, [root, attached, { ...attached, id: 300 }]).state, "blocked");
  assert.equal(reviewCoverage([review, review]).state, "blocked");
});

test("attached original roots do not settle an unfixed legacy finding", async () => {
  const client = {
    getReviewCoverage: () => verifyReviewCoverage(contract, [root, attached]),
    getUnresolvedReviewThreads: () => [
      { id: "open-original-minor", path: "a.js", url: "https://github.com/owner/repo/pull/1#discussion_r200" },
    ],
  };
  assert.equal(client.getReviewCoverage().state, "complete");
  await assert.rejects(requireNoUnresolvedThreads(client, 1), { code: "unresolved-review-threads" });
  client.getUnresolvedReviewThreads = () => [];
  await requireNoUnresolvedThreads(client, 1);
});

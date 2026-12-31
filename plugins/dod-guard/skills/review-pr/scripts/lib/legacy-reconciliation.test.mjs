import assert from "node:assert/strict";
import test from "node:test";
import { requireNoUnresolvedThreads } from "../../../complete-pr/scripts/lib/merge-gates.mjs";
import {
  archived,
  attached,
  body,
  contract,
  HEAD,
  plan,
  post,
  rebuilt,
  review,
  root,
} from "./legacy-reconciliation.test-support.mjs";
import { reviewCoverage, verifyReviewCoverage } from "./review-coverage.mjs";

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

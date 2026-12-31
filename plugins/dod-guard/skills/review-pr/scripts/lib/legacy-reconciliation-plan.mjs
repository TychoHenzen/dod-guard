import { requireCap } from "../../../../lib/github-text.mjs";
import { digest, fail, label, normalized } from "./legacy-reconciliation-evidence.mjs";
import { noteMatches } from "./legacy-reconciliation-notes.mjs";
import { pendingPosts } from "./legacy-reconciliation-pending.mjs";
import { fileMarker, widestLabelled } from "./visible-ids.mjs";

function rootIdentity(root, contract) {
  return [root.original_commit_id === contract.headSha, root.user?.id === contract.reviewer].every(Boolean);
}
function originalRootMatches(old, actual, contract) {
  return [
    rootIdentity(actual, contract),
    old.path === actual.path,
    old.line === actual.original_line,
    normalized(actual.body) === `${normalized(old.body)}\n\n${label(actual)}`,
  ].every(Boolean);
}
function archiveMatches(contract, { review, oldPayload, allPayload }) {
  if (!(contract && Array.isArray(oldPayload?.comments) && Array.isArray(allPayload?.comments))) return false;
  return [
    oldPayload.body === normalized(review.body),
    oldPayload.commit_id === contract.headSha,
    allPayload.commit_id === contract.headSha,
    oldPayload.comments.length === contract.threaded,
    allPayload.comments.length === contract.expected,
  ].every(Boolean);
}
function originalMatches(contract, roots, oldPayload) {
  const original = roots.filter((root) => !root.in_reply_to_id && root.pull_request_review_id === contract.reviewId);
  return (
    original.length === contract.threaded &&
    oldPayload.comments.every((old) => original.filter((root) => originalRootMatches(old, root, contract)).length === 1)
  );
}
function sameOriginal(old, finding) {
  return [
    old.path === finding.path,
    old.line === finding.line,
    old.side === finding.side,
    normalized(old.body) === normalized(finding.body),
  ].every(Boolean);
}
function missingFindings(oldPayload, allPayload) {
  const matched = new Set();
  for (const old of oldPayload.comments) {
    const candidates = allPayload.comments.filter((finding) => sameOriginal(old, finding));
    if (candidates.length !== 1 || matched.has(candidates[0])) return null;
    matched.add(candidates[0]);
  }
  return allPayload.comments.filter((finding) => !matched.has(finding));
}
function postFor(contract, { index, note, finding }) {
  const content = `${normalized(finding.recoveryBody)}\n\nOriginal review body note:\n${note}`;
  const marker =
    `<!-- dod-guard:legacy-review-reconcile review=${contract.reviewId} ordinal=${index + 1}` +
    ` head=${contract.headSha} sha256=${digest(content)} -->`;
  const postBody = `${content}\n\n${fileMarker(contract.headSha)}\n${marker}`;
  requireCap("reviewComment", widestLabelled(postBody), `Recovered original finding on ${finding.path}`);
  return {
    path: finding.path,
    commit_id: contract.headSha,
    subject_type: "file",
    body: postBody,
  };
}
function uniqueNote(note, omitted, selected) {
  const matching = omitted.filter((finding) => noteMatches(note, finding));
  return matching.length === 1 && !selected.has(matching[0]) ? matching[0] : null;
}
function makePosts(contract, omitted) {
  if (!omitted || omitted.length !== contract.notes.length) return null;
  const selected = new Set(),
    posts = [];
  for (const [index, note] of contract.notes.entries()) {
    const finding = uniqueNote(note, omitted, selected);
    if (!finding) return null;
    selected.add(finding);
    posts.push(postFor(contract, { index, note, finding }));
  }
  return posts;
}
// A read-only recovery plan. The provider review must match its actual archived payload exactly.
export function planLegacyReconciliation(contract, { review, roots, oldPayload, allPayload }) {
  if (!archiveMatches(contract, { review, oldPayload, allPayload }))
    return fail("Archived review identity or finding totals do not match.");
  if (!originalMatches(contract, roots, oldPayload)) return fail("Original provider roots differ from archive.");
  const posts = makePosts(contract, missingFindings(oldPayload, allPayload));
  return posts ? pendingPosts(contract, roots, posts) : fail("Original omitted note has no unique archived finding.");
}

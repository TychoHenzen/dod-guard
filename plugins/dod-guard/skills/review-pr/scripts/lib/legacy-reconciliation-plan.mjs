import {
  digest,
  fail,
  label,
  normalized,
  noteMatches,
  withoutFindingMarker,
} from "./legacy-reconciliation-evidence.mjs";
import { fileMarker } from "./visible-ids.mjs";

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
function missingFindings(oldPayload, allPayload) {
  return allPayload.comments.filter(
    (finding) =>
      !oldPayload.comments.some(
        (old) => old.path === finding.path && normalized(old.body) === withoutFindingMarker(finding.body),
      ),
  );
}
function postFor(contract, { index, note, finding }) {
  const content = `${withoutFindingMarker(finding.body)}\n\nOriginal review body note:\n${note}`;
  const marker =
    `<!-- dod-guard:legacy-review-reconcile review=${contract.reviewId} ordinal=${index + 1}` +
    ` head=${contract.headSha} sha256=${digest(content)} -->`;
  return {
    path: finding.path,
    commit_id: contract.headSha,
    subject_type: "file",
    body: `${content}\n\n${fileMarker(contract.headSha)}\n${marker}`,
  };
}
function makePosts(contract, omitted) {
  if (omitted.length !== contract.notes.length) return null;
  const selected = new Set(),
    posts = [];
  for (const [index, note] of contract.notes.entries()) {
    const matching = omitted.filter((finding) => noteMatches(note, finding));
    if (matching.length !== 1 || selected.has(matching[0])) return null;
    selected.add(matching[0]);
    posts.push(postFor(contract, { index, note, finding: matching[0] }));
  }
  return posts;
}
function samePost(root, post, contract) {
  return [
    root.path === post.path,
    rootIdentity(root, contract),
    root.subject_type === "file",
    [post.body, `${post.body}\n\n${label(root)}`].includes(normalized(root.body)),
  ].every(Boolean);
}
function pendingPosts(contract, roots, posts) {
  const attached = roots.filter(
    (root) =>
      !root.in_reply_to_id &&
      root.pull_request_review_id !== contract.reviewId &&
      String(root.body ?? "").includes(fileMarker(contract.headSha)),
  );
  const matched = new Set();
  for (const root of attached) {
    const candidates = posts.filter((post) => samePost(root, post, contract));
    if (candidates.length !== 1 || matched.has(candidates[0]))
      return fail("Existing recovered root is unknown, changed, or duplicated.");
    matched.add(candidates[0]);
  }
  return {
    state: "planned",
    reviewId: contract.reviewId,
    headSha: contract.headSha,
    posts: posts.filter((post) => !matched.has(post)),
    alreadyAttached: matched.size,
  };
}

// A read-only recovery plan. The provider review must match its actual archived payload exactly.
export function planLegacyReconciliation(contract, { review, roots, oldPayload, allPayload }) {
  if (!archiveMatches(contract, { review, oldPayload, allPayload }))
    return fail("Archived review identity or finding totals do not match.");
  if (!originalMatches(contract, roots, oldPayload)) return fail("Original provider roots differ from archive.");
  const posts = makePosts(contract, missingFindings(oldPayload, allPayload));
  return posts ? pendingPosts(contract, roots, posts) : fail("Original omitted note has no unique archived finding.");
}

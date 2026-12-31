import { fail, label, normalized } from "./legacy-reconciliation-evidence.mjs";
import { fileMarker } from "./visible-ids.mjs";

function samePost(root, post, contract) {
  return [
    root.path === post.path,
    root.original_commit_id === contract.headSha,
    root.user?.id === contract.reviewer,
    root.subject_type === "file",
    [post.body, `${post.body}\n\n${label(root)}`].includes(normalized(root.body)),
  ].every(Boolean);
}
export function pendingPosts(contract, roots, posts) {
  const attached = roots.filter((root) =>
    [
      !root.in_reply_to_id,
      root.pull_request_review_id !== contract.reviewId,
      String(root.body ?? "").includes(fileMarker(contract.headSha)),
    ].every(Boolean),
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

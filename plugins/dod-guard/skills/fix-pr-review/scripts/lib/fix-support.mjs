function isRestComment(node) {
  return node?.pull_request_review_id !== undefined;
}

function reviewThreadNodes(payload) {
  if (Array.isArray(payload)) {
    return payload.flatMap(reviewThreadNodes);
  }
  if (isRestComment(payload)) {
    return [payload];
  }
  if (Array.isArray(payload?.pages)) {
    return payload.pages.flatMap(reviewThreadNodes);
  }
  return (
    payload.data?.repository?.pullRequest?.reviewThreads?.nodes ??
    payload.reviewThreads?.nodes ??
    payload.reviewThreads ??
    []
  );
}

function threadFinding(thread, comment) {
  return {
    body: comment.body ?? "",
    commentId: comment.databaseId,
    commitSha: comment.commit?.oid,
    file: thread.path,
    id: `GH-${comment.databaseId}`,
    isOutdated: Boolean(thread.isOutdated),
    isResolved: Boolean(thread.isResolved),
    line: thread.line ?? thread.originalLine,
    // Outdated only means later commits moved the anchor; the claim still needs
    // revalidation.
    reviewState: thread.isResolved ? "stale" : "open",
    threadId: thread.id,
    url: comment.url,
  };
}

// REST review comments carry no thread or resolution state; revalidation
// decides whether the claim still holds.
function restCommentFinding(comment) {
  return {
    body: comment.body ?? "",
    commentId: comment.id,
    commitSha: comment.commit_id,
    file: comment.path,
    id: `GH-${comment.id}`,
    isOutdated: !Number.isInteger(comment.line),
    isResolved: null,
    line: comment.line ?? comment.original_line,
    reviewState: "open",
    threadId: null,
    url: comment.html_url,
  };
}

function nodeFindings(node) {
  if (isRestComment(node)) {
    return node.in_reply_to_id ? [] : [restCommentFinding(node)];
  }
  const comment = node.comments?.nodes?.[0] ?? node.comments?.[0];
  if (!comment?.databaseId) {
    return [];
  }
  return [threadFinding(node, comment)];
}

function threadFindings(payload) {
  return reviewThreadNodes(payload).flatMap(nodeFindings);
}

function requireSelection(chosen, requested) {
  const found = new Set(chosen.map((finding) => finding.id));
  const missing = [...requested].filter((id) => !found.has(id));
  if (missing.length > 0) {
    throw new Error(`Selected GitHub finding not found: ${missing.join(", ")}`);
  }
  const duplicateIds = chosen.map((finding) => finding.id).filter((id, index, ids) => ids.indexOf(id) !== index);
  if (duplicateIds.length > 0) {
    throw new Error(`Ambiguous GitHub finding: ${[...new Set(duplicateIds)].join(", ")}`);
  }
}

function normalizeGitHubReviewThreads(payload, selected = []) {
  const requested = new Set(selected.map((id) => id.toUpperCase()));
  let chosen = threadFindings(payload);
  if (requested.size > 0) {
    chosen = chosen.filter((finding) => requested.has(finding.id));
  }
  requireSelection(chosen, requested);
  return chosen;
}

export { normalizeGitHubReviewThreads };

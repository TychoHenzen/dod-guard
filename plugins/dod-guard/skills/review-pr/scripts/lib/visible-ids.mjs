// Puts each posted inline review comment's own GH-<id> in its body, so the id the report prints is also
// visible on GitHub. The id is the comment id, which exists only after the post, so this is an edit.

const labelOf = (comment) => `GH-${comment.id}`;

// GitHub's review endpoint takes no whole-file comment, so one is posted on its own after the review. It carries
// this marker with the reviewed head, which is how label and report tie it to the review.
const fileMarker = (headSha) => `<!-- dod-guard:review-pr file-thread head=${headSha} -->`;
const findingMarker = (headSha, ordinal) => `<!-- dod-guard:review-pr finding=${ordinal} head=${headSha} -->`;

// A top-level comment of this review: one of its own threads, or a whole-file comment marked with its head.
function belongsToReview(comment, reviewId, headSha) {
  const own =
    comment.pull_request_review_id === reviewId || (Boolean(headSha) && comment.body?.includes(fileMarker(headSha)));
  return own && !comment.in_reply_to_id;
}

// A comment as it reads after the id edit, with the widest id a comment can
// have, so a size check made before the post also holds after the edit.
function widestLabelled(body) {
  return `${body.trimEnd()}\n\n${labelOf({ id: Number.MAX_SAFE_INTEGER })}`;
}

function lastLine(body) {
  return body.trimEnd().split("\n").at(-1);
}

// The edits still owed: top-level comments of this review whose body does not already end with their own id.
function visibleIdEdits(reviewId, reviewComments, headSha) {
  return reviewComments
    .filter((comment) => belongsToReview(comment, reviewId, headSha))
    .filter((comment) => lastLine(comment.body) !== labelOf(comment))
    .map((comment) => ({ id: comment.id, body: `${comment.body.trimEnd()}\n\n${labelOf(comment)}` }));
}

export { belongsToReview, fileMarker, findingMarker, visibleIdEdits, widestLabelled };

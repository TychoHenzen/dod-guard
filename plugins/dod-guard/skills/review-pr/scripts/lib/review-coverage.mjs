import { MARKER } from "./review-body.mjs";
import { belongsToReview } from "./visible-ids.mjs";

const COUNTS = /^Findings: (\d+) BLOCKER, (\d+) MAJOR, (\d+) MINOR\. Threads to fix: (\d+)\.$/m;
const ALL = /<!-- dod-guard:review-pr all-findings=(\d+) -->/g;
const FINDING = /<!-- dod-guard:review-pr finding=(\d+) head=([0-9a-f]{40}) -->/g;
const blocked = (reason) => ({ state: "blocked", reason });

// Old fully threaded reviews remain valid. A legacy body admitting omitted
// findings can't be turned into a second formal review or treated as complete.
const totalOf = (counts) =>
  counts
    ?.slice(1, 4)
    .map(Number)
    .reduce((sum, n) => sum + n, 0);

function legacyCoverage(review, counts) {
  const total = totalOf(counts);
  const threads = Number(counts?.[4]);
  if ((counts && total !== threads) || /### (?:Minor notes|Deferred findings)/u.test(review.body)) {
    return blocked(
      `Legacy review ${review.id} has unthreaded original findings; ` +
        "complete scoped corrective work using preserved original evidence; do not merge or review again.",
    );
  }
  if (!counts) return { state: "legacy" };
  const [, headSha] = review.body.match(MARKER);
  if (!Number.isSafeInteger(threads) || threads < 0 || !Number.isSafeInteger(review.id)) {
    return blocked("Legacy review finding count is malformed.");
  }
  return { state: "verify-legacy", reviewId: review.id, headSha, expected: threads };
}

// Read this before fetching comments. `none` is a PR with no formal review;
// complete-pr's existing independent/manual route remains unchanged.
export function reviewCoverage(reviews) {
  const formal = reviews.filter((review) => typeof review?.body === "string" && MARKER.test(review.body));
  if (formal.length === 0) {
    const malformed = reviews.some((review) => String(review?.body ?? "").includes("<!-- dod-guard:review-pr head="));
    return malformed ? blocked("The formal review marker could not be verified.") : { state: "none" };
  }
  if (formal.length !== 1) return blocked("More than one formal review is present; do not merge.");
  const [review] = formal;
  const counts = review.body.match(COUNTS);
  const all = [...review.body.matchAll(ALL)];
  if (all.length === 0) {
    return review.body.includes("dod-guard:review-pr all-findings=")
      ? blocked("The formal review all-findings marker is malformed.")
      : legacyCoverage(review, counts);
  }
  return allCoverage(review, counts, all);
}

function allCoverage(review, counts, all) {
  const [, headSha] = review.body.match(MARKER);
  const expected = Number(all[0][1]);
  const countsMatch =
    Number.isSafeInteger(expected) &&
    expected >= 0 &&
    counts &&
    expected === totalOf(counts) &&
    expected === Number(counts[4]);
  const identity =
    headSha.length === 40 &&
    Number.isSafeInteger(review.id) &&
    (review.commit_id === undefined || review.commit_id === headSha);
  if (all.length !== 1 || !countsMatch || !identity) {
    return blocked("The formal review's all-findings contract is malformed or inconsistent.");
  }
  return { state: "verify", reviewId: review.id, headSha, expected };
}

function ordinalOf(comment, headSha) {
  const markers = [...String(comment?.body ?? "").matchAll(FINDING)];
  if (markers.length !== 1 || markers[0][2] !== headSha) return null;
  const ordinal = Number(markers[0][1]);
  return Number.isSafeInteger(ordinal) ? ordinal : null;
}

function validRoot(comment, ordinal, expected, ids, ordinals) {
  const commentId = Number.isSafeInteger(comment.id) && !ids.has(comment.id);
  const numbered = ordinal !== null && ordinal >= 1 && ordinal <= expected && !ordinals.has(ordinal);
  return commentId && numbered && String(comment.body).trimEnd().split("\n").at(-1) === `GH-${comment.id}`;
}
// The original review posts one root comment per numbered finding. Verify
// exact identity/coverage, not just the number of currently open threads.
function verifyLegacyCoverage(contract, comments) {
  const roots = comments.filter((comment) => belongsToReview(comment, contract.reviewId, contract.headSha));
  const ids = roots.map(({ id }) => id);
  if (ids.length !== contract.expected || !ids.every(Number.isSafeInteger) || new Set(ids).size !== ids.length) {
    return blocked(`Legacy review ${contract.reviewId} has ${ids.length} of ${contract.expected} original threads.`);
  }
  return { state: "legacy" };
}

export function verifyReviewCoverage(contract, comments) {
  if (contract.state === "verify-legacy") return verifyLegacyCoverage(contract, comments);
  if (contract.state !== "verify") return contract;
  const { reviewId, headSha, expected } = contract;
  const roots = comments.filter((comment) => belongsToReview(comment, reviewId, headSha));
  const ids = new Set();
  const ordinals = new Set();
  for (const comment of roots) {
    const ordinal = ordinalOf(comment, headSha);
    if (!validRoot(comment, ordinal, expected, ids, ordinals)) {
      return blocked(`Review ${reviewId} has a missing, duplicate, or unlabelled original finding thread.`);
    }
    ids.add(comment.id);
    ordinals.add(ordinal);
  }
  if (ordinals.size !== expected) {
    return blocked(`Review ${reviewId} has ${ordinals.size} of ${expected} original finding threads; do not merge.`);
  }
  return { state: "complete", reviewId, headSha, expected };
}

import { verifyLegacyReconciliation } from "./legacy-reconciliation-coverage.mjs";
import { blocked } from "./review-coverage-contract.mjs";
import { belongsToReview } from "./visible-ids.mjs";

export { reviewCoverage } from "./review-coverage-contract.mjs";

const FINDING = /<!-- dod-guard:review-pr finding=(\d+) head=([0-9a-f]{40}) -->/g;

function ordinalOf(comment, headSha) {
  const markers = [...String(comment?.body ?? "").matchAll(FINDING)];
  if (markers.length !== 1 || markers[0][2] !== headSha) return null;
  const ordinal = Number(markers[0][1]);
  return Number.isSafeInteger(ordinal) ? ordinal : null;
}

function validOrdinal(ordinal, { expected, ordinals }) {
  return ordinal !== null && ordinal >= 1 && ordinal <= expected && !ordinals.has(ordinal);
}

function validRoot(comment, ordinal, tracking) {
  const commentId = Number.isSafeInteger(comment.id) && !tracking.ids.has(comment.id);
  return (
    commentId &&
    validOrdinal(ordinal, tracking) &&
    String(comment.body).trimEnd().split("\n").at(-1) === "GH-" + comment.id
  );
}

function rootsOf(contract, comments) {
  return comments.filter((comment) => belongsToReview(comment, contract.reviewId, contract.headSha));
}

function verifyLegacyCoverage(contract, comments) {
  const ids = rootsOf(contract, comments).map(({ id }) => id);
  if (ids.length !== contract.expected || !ids.every(Number.isSafeInteger) || new Set(ids).size !== ids.length) {
    return blocked(
      "Legacy review " + contract.reviewId + " has " + ids.length + " of " + contract.expected + " original threads.",
    );
  }
  return { state: "legacy" };
}

// Check original numbered roots, not merely the currently open threads.
function verifyNumbered(contract, comments) {
  const { reviewId, headSha, expected } = contract;
  const tracking = { expected, ids: new Set(), ordinals: new Set() };
  for (const comment of rootsOf(contract, comments)) {
    const ordinal = ordinalOf(comment, headSha);
    if (!validRoot(comment, ordinal, tracking)) {
      return blocked("Review " + reviewId + " has a missing, duplicate, or unlabelled original finding thread.");
    }
    tracking.ids.add(comment.id);
    tracking.ordinals.add(ordinal);
  }
  if (tracking.ordinals.size !== expected) {
    return blocked(
      "Review " +
        reviewId +
        " has " +
        tracking.ordinals.size +
        " of " +
        expected +
        " original finding threads; do not merge.",
    );
  }
  return { state: "complete", reviewId, headSha, expected };
}

export function verifyReviewCoverage(contract, comments) {
  if (contract.state === "verify-legacy-reconciled") return verifyLegacyReconciliation(contract, comments);
  if (contract.state === "verify-legacy") return verifyLegacyCoverage(contract, comments);
  if (contract.state !== "verify") return contract;
  return verifyNumbered(contract, comments);
}

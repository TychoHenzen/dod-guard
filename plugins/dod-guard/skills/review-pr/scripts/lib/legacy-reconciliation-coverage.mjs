import { createHash } from "node:crypto";
import { belongsToReview, fileMarker } from "./visible-ids.mjs";

const LEGACY =
  /<!-- dod-guard:legacy-review-reconcile review=(\d+) ordinal=(\d+) head=([0-9a-f]{40}) sha256=([0-9a-f]{64}) -->/g;
const digest = (body) => createHash("sha256").update(body).digest("hex");
const failure = (reason) => ({ state: "blocked", reason: `Legacy review reconciliation: ${reason}` });

function reconciliationIndex(root, contract) {
  const body = String(root.body ?? "").trimEnd();
  const markers = [...body.matchAll(LEGACY)];
  if (markers.length !== 1 || Number(markers[0][1]) !== contract.reviewId || markers[0][3] !== contract.headSha)
    return -1;
  const ordinal = Number(markers[0][2]);
  const index = ordinal - 1;
  if (!Number.isSafeInteger(ordinal) || index < 0 || index >= contract.notes.length) return -1;
  const suffix = `\n\n${fileMarker(contract.headSha)}\n${markers[0][0]}\n\nGH-${root.id}`;
  if (!body.endsWith(suffix)) return -1;
  const source = body.slice(0, -suffix.length);
  if (digest(source) !== markers[0][4] || !source.endsWith(`\n\nOriginal review body note:\n${contract.notes[index]}`))
    return -1;
  const path = contract.notes[index].match(/^- `(.+):\d+` /u)?.[1];
  if (
    root.path !== path ||
    root.original_commit_id !== contract.headSha ||
    root.user?.id !== contract.reviewer ||
    root.subject_type !== "file"
  )
    return -1;
  return index;
}

export function verifyLegacyReconciliation(contract, comments) {
  const roots = comments.filter((comment) => belongsToReview(comment, contract.reviewId, contract.headSha));
  const ids = new Set(),
    ordinals = new Set();
  let original = 0;
  for (const root of roots) {
    if (!Number.isSafeInteger(root.id) || ids.has(root.id) || !String(root.body).trimEnd().endsWith(`\nGH-${root.id}`))
      return failure("missing, duplicate, or unlabelled original root.");
    ids.add(root.id);
    if (root.pull_request_review_id === contract.reviewId) {
      if (
        root.original_commit_id !== contract.headSha ||
        root.user?.id !== contract.reviewer ||
        String(root.body).includes("dod-guard:legacy-review-reconcile")
      )
        return failure("original provider root identity differs.");
      original++;
      continue;
    }
    const ordinal = reconciliationIndex(root, contract);
    if (ordinal < 0 || ordinals.has(ordinal)) return failure("missing, duplicate, edited, or unknown reconciled root.");
    ordinals.add(ordinal);
  }
  if (original !== contract.threaded || ordinals.size !== contract.notes.length || roots.length !== contract.expected) {
    return failure(
      `has ${original + ordinals.size} of ${contract.expected} authenticated original findings; do not merge.`,
    );
  }
  // Resolution of every actual provider root is independently checked by complete-pr.
  return { state: "complete", reviewId: contract.reviewId, headSha: contract.headSha, expected: contract.expected };
}

import { digest, fail, label } from "./legacy-reconciliation-evidence.mjs";
import { notePath, noteSeverity, rootSeverity } from "./legacy-reconciliation-notes.mjs";
import { belongsToReview, fileMarker } from "./visible-ids.mjs";

const LEGACY =
  /<!-- dod-guard:legacy-review-reconcile review=(\d+) ordinal=(\d+) head=([0-9a-f]{40}) sha256=([0-9a-f]{64}) -->/g;
function rootIdentity(root, contract) {
  return root.original_commit_id === contract.headSha && root.user?.id === contract.reviewer;
}
function validIndex(markers, contract) {
  const marker = markers[0];
  if (
    ![markers.length === 1, Number(marker?.[1]) === contract.reviewId, marker?.[3] === contract.headSha].every(Boolean)
  )
    return -1;
  const index = Number(marker[2]) - 1;
  return [Number.isSafeInteger(index), index >= 0, index < contract.notes.length].every(Boolean) ? index : -1;
}
function validText(root, contract, { body, marker, index }) {
  const suffix = `\n\n${fileMarker(contract.headSha)}\n${marker[0]}\n\n${label(root)}`;
  if (!body.endsWith(suffix)) return false;
  const source = body.slice(0, -suffix.length);
  return [
    digest(source) === marker[4],
    source.endsWith(`\n\nOriginal review body note:\n${contract.notes[index]}`),
    rootSeverity(source) === noteSeverity(contract.notes[index]),
  ].every(Boolean);
}
function reconciliationIndex(root, contract) {
  const body = String(root.body ?? "").trimEnd();
  const markers = [...body.matchAll(LEGACY)];
  const index = validIndex(markers, contract);
  if (index < 0) return -1;
  const valid = [
    rootIdentity(root, contract),
    root.path === notePath(contract.notes[index]),
    root.subject_type === "file",
    validText(root, contract, { body, marker: markers[0], index }),
  ].every(Boolean);
  return valid ? index : -1;
}
function validRoots(roots) {
  return (
    roots.every(
      (root) =>
        Number.isSafeInteger(root.id) &&
        String(root.body)
          .trimEnd()
          .endsWith(`\n${label(root)}`),
    ) && new Set(roots.map((root) => root.id)).size === roots.length
  );
}
function originalSeveritiesValid(roots, contract) {
  return Object.entries(contract.severities).every(
    ([severity, count]) =>
      roots.filter((root) => rootSeverity(root.body) === severity).length +
        contract.notes.filter((note) => noteSeverity(note) === severity).length ===
      count,
  );
}
function originalRootsValid(roots, contract) {
  return (
    roots.length === contract.threaded &&
    originalSeveritiesValid(roots, contract) &&
    roots.every(
      (root) => rootIdentity(root, contract) && !String(root.body).includes("dod-guard:legacy-review-reconcile"),
    )
  );
}
function reconciledRootsValid(roots, contract) {
  const ordinals = roots.map((root) => reconciliationIndex(root, contract));
  return (
    ordinals.length === contract.notes.length && !ordinals.includes(-1) && new Set(ordinals).size === ordinals.length
  );
}
export function verifyLegacyReconciliation(contract, comments) {
  const roots = comments.filter((comment) => belongsToReview(comment, contract.reviewId, contract.headSha));
  if (!validRoots(roots)) return fail("missing, duplicate, or unlabelled original root.");
  const original = roots.filter((root) => root.pull_request_review_id === contract.reviewId);
  const attached = roots.filter((root) => root.pull_request_review_id !== contract.reviewId);
  if (!originalRootsValid(original, contract)) return fail("original provider root identity differs.");
  if (!reconciledRootsValid(attached, contract)) return fail("missing, duplicate, edited, or unknown reconciled root.");
  // Resolution of every actual provider root is independently checked by complete-pr.
  return { state: "complete", reviewId: contract.reviewId, headSha: contract.headSha, expected: contract.expected };
}

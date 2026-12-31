import { createHash } from "node:crypto";

export const digest = (body) => createHash("sha256").update(body).digest("hex");
export const normalized = (s) =>
  String(s ?? "")
    .replace(/\r\n/g, "\n")
    .trimEnd();
export const label = (root) => `GH-${root.id}`;
export const fail = (reason) => ({ state: "blocked", reason: `Legacy review reconciliation: ${reason}` });

import { notesFor } from "./legacy-reconciliation-notes.mjs";

const MAX_FINDINGS = 100;
// Only the specific legacy format with every omitted original note visible is recoverable.
export function legacyPlanContract(review, { head, expected, threaded, severities }) {
  const notes = notesFor(normalized(review.body), severities, threaded);
  const valid = [
    Number.isSafeInteger(expected),
    expected <= MAX_FINDINGS,
    Number.isSafeInteger(threaded),
    threaded >= 0,
    expected > threaded,
    notes.length === expected - threaded,
    new Set(notes).size === notes.length,
    /^[0-9a-f]{40}$/u.test(head),
    review.commit_id === head,
    Number.isSafeInteger(review.user?.id),
    Number.isSafeInteger(review.id),
  ].every(Boolean);
  return valid
    ? { reviewId: review.id, headSha: head, expected, threaded, severities, notes, reviewer: review.user.id }
    : null;
}

import { createHash } from "node:crypto";

export const digest = (body) => createHash("sha256").update(body).digest("hex");
export const normalized = (s) =>
  String(s ?? "")
    .replace(/\r\n/g, "\n")
    .trimEnd();
export const label = (root) => `GH-${root.id}`;
export const fail = (reason) => ({ state: "blocked", reason: `Legacy review reconciliation: ${reason}` });
export const withoutFindingMarker = (body) =>
  normalized(body).replace(/\n\n<!-- dod-guard:review-pr finding=\d+ head=[0-9a-f]{40} -->$/u, "");
export const notePath = (note) => note.match(/^- `(.+):\d+` /u)?.[1];

const MAX_FINDINGS = 100;
function notesFor(body) {
  const heading = "\n### Minor notes\n";
  const start = body.indexOf(heading);
  if (start < 0 || body.includes("\n### Deferred findings")) return [];
  const section = body.slice(start + heading.length).split(/\n(?:<details>|### )/u)[0];
  return section.split("\n").filter((line) => /^- `[^`]+:\d+` .+$/u.test(line));
}

// Only the specific legacy format with every omitted original note visible is recoverable.
export function legacyPlanContract(review, { head, expected, threaded }) {
  const notes = notesFor(normalized(review.body));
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
  return valid ? { reviewId: review.id, headSha: head, expected, threaded, notes, reviewer: review.user.id } : null;
}

function scannerSummary(body) {
  const rules = new Map();
  for (const match of normalized(body).matchAll(/^- `([^`]+)` line \d+: /gm)) {
    rules.set(match[1], (rules.get(match[1]) ?? 0) + 1);
  }
  return [...rules]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([r, n]) => `\`${r}\` x${n}`)
    .join(", ");
}

function scannerNoteMatches(summary, heading, body) {
  const match = summary.match(/^(\d+) quality-guard findings?: (.+)$/u);
  return Boolean(
    match && heading === `quality-guard structural findings (${match[1]})` && scannerSummary(body) === match[2],
  );
}

export function noteMatches(note, finding) {
  const title = normalized(finding.body).split("\n")[0];
  const summary = note.replace(/^- `.+:\d+` /u, "");
  if (notePath(note) !== finding.path || !title.startsWith("**MINOR** ")) return false;
  const heading = title.slice("**MINOR** ".length);
  return summary === heading || scannerNoteMatches(summary, heading, finding.body);
}

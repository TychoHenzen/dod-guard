import { createHash } from "node:crypto";
import { fileMarker } from "./visible-ids.mjs";

const digest = (s) => createHash("sha256").update(s).digest("hex");
const fail = (reason) => ({ state: "blocked", reason });
const label = (root) => `GH-${root.id}`;
const normalized = (s) =>
  String(s ?? "")
    .replace(/\r\n/g, "\n")
    .trimEnd();
const marker = (id, index, head, body) =>
  `<!-- dod-guard:legacy-review-reconcile review=${id} ordinal=${index + 1} head=${head} sha256=${digest(body)} -->`;

function notesFor(body) {
  const start = body.indexOf("\n### Minor notes\n");
  if (start < 0 || body.includes("\n### Deferred findings")) return [];
  const section = body.slice(start + "\n### Minor notes\n".length).split(/\n(?:<details>|### )/u)[0];
  return section.split("\n").filter((line) => /^- `[^`]+:\d+` .+$/u.test(line));
}

// Only the specific legacy format with every omitted original note visible is recoverable.
export function legacyPlanContract(review, head, expected, threaded) {
  const notes = notesFor(normalized(review.body));
  if (
    !(
      Number.isSafeInteger(expected) &&
      expected <= 100 &&
      threaded >= 0 &&
      expected > threaded &&
      notes.length === expected - threaded &&
      new Set(notes).size === notes.length &&
      review.commit_id === head &&
      Number.isSafeInteger(review.user?.id)
    )
  )
    return null;
  return { reviewId: review.id, headSha: head, expected, threaded, notes, reviewer: review.user.id };
}

function notePath(note) {
  return note.match(/^- `(.+):\d+` /u)?.[1];
}

function noteMatches(note, finding) {
  const title = normalized(finding.body).split("\n")[0];
  const summary = note.replace(/^- `.+:\d+` /u, "");
  if (notePath(note) !== finding.path || !title.startsWith("**MINOR** ")) return false;
  const heading = title.slice("**MINOR** ".length);
  if (summary === heading) return true;
  const match = summary.match(/^(\d+) quality-guard findings?: (.+)$/u);
  if (!match || heading !== `quality-guard structural findings (${match[1]})`) return false;
  const rules = new Map();
  for (const m of normalized(finding.body).matchAll(/^- `([^`]+)` line \d+: /gm)) {
    rules.set(m[1], (rules.get(m[1]) ?? 0) + 1);
  }
  return (
    [...rules]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([r, n]) => `\`${r}\` x${n}`)
      .join(", ") === match[2]
  );
}

function withoutFindingMarker(body) {
  return normalized(body).replace(/\n\n<!-- dod-guard:review-pr finding=\d+ head=[0-9a-f]{40} -->$/u, "");
}

function originalRootMatches(old, actual, contract) {
  return (
    actual.pull_request_review_id === contract.reviewId &&
    actual.original_commit_id === contract.headSha &&
    actual.user?.id === contract.reviewer &&
    old.path === actual.path &&
    old.line === actual.original_line &&
    normalized(actual.body) === `${normalized(old.body)}\n\n${label(actual)}`
  );
}

// A read-only recovery plan. The pre-existing provider review must match its actual archived payload exactly.
export function planLegacyReconciliation(contract, review, roots, oldPayload, allPayload) {
  if (
    !contract ||
    oldPayload.body !== normalized(review.body) ||
    oldPayload.commit_id !== contract.headSha ||
    allPayload.commit_id !== contract.headSha ||
    oldPayload.comments.length !== contract.threaded ||
    allPayload.comments.length !== contract.expected
  )
    return fail("Archived review identity or finding totals do not match.");
  const original = roots.filter((root) => !root.in_reply_to_id && root.pull_request_review_id === contract.reviewId);
  if (
    original.length !== contract.threaded ||
    !oldPayload.comments.every(
      (old) => original.filter((root) => originalRootMatches(old, root, contract)).length === 1,
    )
  )
    return fail("Original provider roots differ from archive.");
  const omitted = allPayload.comments.filter(
    (finding) =>
      !oldPayload.comments.some(
        (old) => old.path === finding.path && normalized(old.body) === withoutFindingMarker(finding.body),
      ),
  );
  if (omitted.length !== contract.notes.length) return fail("Original omissions are ambiguous.");
  const used = new Set();
  const posts = [];
  for (const [index, note] of contract.notes.entries()) {
    const matching = omitted.filter((candidate) => noteMatches(note, candidate));
    if (matching.length !== 1 || used.has(matching[0]))
      return fail("Original omitted note has no unique archived finding.");
    const finding = matching[0];
    used.add(finding);
    const body = `${withoutFindingMarker(finding.body)}\n\nOriginal review body note:\n${note}`;
    posts.push({
      path: finding.path,
      commit_id: contract.headSha,
      subject_type: "file",
      body: `${body}\n\n${fileMarker(contract.headSha)}\n${marker(contract.reviewId, index, contract.headSha, body)}`,
    });
  }
  return pendingPosts(contract, roots, posts);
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
    const candidates = posts.filter(
      (post) =>
        root.path === post.path &&
        root.original_commit_id === post.commit_id &&
        root.user?.id === contract.reviewer &&
        root.subject_type === "file" &&
        [post.body, `${post.body}\n\n${label(root)}`].includes(normalized(root.body)),
    );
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

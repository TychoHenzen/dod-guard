import { planLegacyReconciliation } from "./legacy-reconciliation-plan.mjs";
import { reviewCoverage } from "./review-coverage.mjs";

const HEAD = "f15c17c76284daab8892d35d6b48565e493d3a77";
const REVIEW_ID = 6_571_211_961;
const user = { id: 9157 };
const body = [
  `<!-- dod-guard:review-pr head=${HEAD} recommendation=REQUEST_CHANGES -->`,
  "Findings: 0 BLOCKER, 1 MAJOR, 1 MINOR. Threads to fix: 1.",
  "",
  "### Minor notes",
  "",
  "These do not block the merge and need no reply.",
  "- `a.js:12` A small omission.",
].join("\n");
const review = { id: REVIEW_ID, commit_id: HEAD, body, user };
const original = { path: "b.js", line: 2, body: "**MAJOR** Original issue" };
const archived = { commit_id: HEAD, body, comments: [original] };
const rebuilt = {
  commit_id: HEAD,
  comments: [
    original,
    {
      path: "a.js",
      line: 12,
      body: "**MINOR** A small omission.\n\nEvidence: the exact archived review finding.",
      recoveryBody: "**MINOR** A small omission.\n\nEvidence: the exact archived review finding.",
      sourcePath: "a.js",
      sourceLine: 12,
      severity: "MINOR",
      headline: "A small omission.",
    },
  ],
};
const root = {
  ...original,
  id: 100,
  original_commit_id: HEAD,
  original_line: 2,
  user,
  pull_request_review_id: REVIEW_ID,
  body: `${original.body}\n\nGH-100`,
};
const contract = reviewCoverage([review]);
const plan = (roots = [root], old = archived, all = rebuilt) =>
  planLegacyReconciliation(contract, { review, roots, oldPayload: old, allPayload: all });
const post = plan().posts[0];
const attached = {
  ...post,
  id: 200,
  user,
  pull_request_review_id: 999,
  original_commit_id: HEAD,
  body: `${post.body}\n\nGH-200`,
};

export { archived, attached, body, contract, HEAD, plan, post, rebuilt, review, root };

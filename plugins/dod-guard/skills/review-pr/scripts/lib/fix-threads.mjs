import { SEVERITY_RANK } from "./reviewer-results.mjs";

// Every original kept finding receives an actionable thread. The queue reads paginated threads.

// ASSUMPTION: within one severity, a judged finding is worse than a scanner group, and the lenses
// rank feature, reliability, design, hygiene: a missing behavior or a failure path costs a user
// more than a structural or consistency problem. A finding several lenses found takes the best rank.
const LENS_ORDER = Object.freeze([
  "review-pr-feature",
  "review-pr-reliability",
  "review-pr-design",
  "review-pr-hygiene",
]);
const SCANNER_RANK = LENS_ORDER.length;

function lensRank(finding) {
  if (finding.scanner) {
    return SCANNER_RANK;
  }
  const ranks = (finding.reviewers ?? []).map((name) => LENS_ORDER.indexOf(name)).filter((rank) => rank >= 0);
  return Math.min(SCANNER_RANK - 1, ...ranks);
}

function worstFirst(left, right) {
  const bySeverity = SEVERITY_RANK[right.severity] - SEVERITY_RANK[left.severity];
  return bySeverity || lensRank(left) - lensRank(right);
}

// Sort by urgency without discarding any original finding.
function splitFixThreads(findings) {
  return { threads: [...findings].sort(worstFirst), deferred: [] };
}

export { splitFixThreads };

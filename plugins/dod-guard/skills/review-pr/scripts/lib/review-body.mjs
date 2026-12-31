import { requireCap } from "../../../../lib/github-text.mjs";
import { INFO_LISTED, infoOverflow, infoSection } from "./review-info.mjs";

// The body records the exact expected thread count. Each original finding is
// carried by its own numbered actionable comment, never a body-only note.
const MARKER = /<!-- dod-guard:review-pr head=([0-9a-f]{7,40}) recommendation=(APPROVE|REQUEST_CHANGES|BLOCK) -->/;

function marker(headSha, recommendation) {
  return `<!-- dod-guard:review-pr head=${headSha} recommendation=${recommendation} -->`;
}

function reviewBody({ headSha, recommendation, counts, threads, unchanged }) {
  return [
    marker(headSha, recommendation),
    `<!-- dod-guard:review-pr all-findings=${threads} -->`,
    "## dod-guard review",
    "",
    `Recommendation: **${recommendation}**`,
    `Findings: ${counts.BLOCKER} BLOCKER, ${counts.MAJOR} MAJOR, ${counts.MINOR} MINOR. Threads to fix: ${threads}.`,
    ...infoSection(unchanged),
  ].join("\n");
}

function bodyBound() {
  const widest = Number.MAX_SAFE_INTEGER;
  const info = { file: "f".repeat(400), rule: "r".repeat(400), count: widest };
  const counts = { BLOCKER: widest, MAJOR: widest, MINOR: widest };
  const body = reviewBody({
    headSha: "0".repeat(40),
    recommendation: "REQUEST_CHANGES",
    counts,
    threads: widest,
    unchanged: Array.from({ length: INFO_LISTED }, () => info),
  });
  return body.length + infoOverflow(widest)[0].length + 1;
}

function requirePostableBody(body) {
  return requireCap("reviewBody", body, "The review body");
}

export { bodyBound, MARKER, requirePostableBody, reviewBody };

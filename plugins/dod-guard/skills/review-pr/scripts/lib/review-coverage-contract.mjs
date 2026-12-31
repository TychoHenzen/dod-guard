import { legacyPlanContract } from "./legacy-reconciliation-evidence.mjs";
import { MARKER } from "./review-body.mjs";

const COUNTS = /^Findings: (\d+) BLOCKER, (\d+) MAJOR, (\d+) MINOR\. Threads to fix: (\d+)\.$/m;
const ALL = /<!-- dod-guard:review-pr all-findings=(\d+) -->/g;
export const blocked = (reason) => ({ state: "blocked", reason });
const validCount = (value) => Number.isSafeInteger(value) && value >= 0;
const totalOf = (counts) =>
  counts
    ?.slice(1, 4)
    .map(Number)
    .reduce((sum, n) => sum + n, 0);

// A legacy body admitting omitted findings cannot count as complete.
function hasLegacyOmission(review, counts, threads) {
  return (counts && totalOf(counts) !== threads) || /### (?:Minor notes|Deferred findings)/u.test(review.body);
}

function omittedLegacyCoverage(review, counts, threads) {
  const [, head] = review.body.match(MARKER);
  const severities = counts ? { BLOCKER: Number(counts[1]), MAJOR: Number(counts[2]), MINOR: Number(counts[3]) } : null;
  const recovery = legacyPlanContract(review, { head, expected: totalOf(counts), threaded: threads, severities });
  return recovery
    ? { state: "verify-legacy-reconciled", ...recovery }
    : blocked(
        "Legacy review " +
          review.id +
          " has unthreaded original findings; " +
          "complete scoped corrective work using preserved original evidence; do not merge or review again.",
      );
}
function legacyCoverage(review, counts) {
  const threads = Number(counts?.[4]);
  if (hasLegacyOmission(review, counts, threads)) return omittedLegacyCoverage(review, counts, threads);
  if (!counts) return { state: "legacy" };
  const [, headSha] = review.body.match(MARKER);
  if (!(validCount(threads) && Number.isSafeInteger(review.id))) {
    return blocked("Legacy review finding count is malformed.");
  }
  return { state: "verify-legacy", reviewId: review.id, headSha, expected: threads };
}

function countsMatch(counts, expected) {
  return validCount(expected) && counts && expected === totalOf(counts) && expected === Number(counts[4]);
}

function validIdentity(review, headSha) {
  return (
    headSha.length === 40 &&
    Number.isSafeInteger(review.id) &&
    (review.commit_id === undefined || review.commit_id === headSha)
  );
}

function allCoverage(review, counts, all) {
  const [, headSha] = review.body.match(MARKER);
  const expected = Number(all[0][1]);
  if (all.length !== 1 || !countsMatch(counts, expected) || !validIdentity(review, headSha)) {
    return blocked("The formal review's all-findings contract is malformed or inconsistent.");
  }
  return { state: "verify", reviewId: review.id, headSha, expected };
}

function declaredCounts(body) {
  const lines = body.match(/^Findings:.*$/gm) ?? [];
  if (lines.length > 1) return { error: "The formal review declares more than one Findings count line." };
  if (lines.length === 0) return { counts: undefined };
  const counts = lines[0].match(COUNTS);
  return counts ? { counts } : { error: "The formal review Findings count line is malformed." };
}

function contractFor(review) {
  const { counts, error } = declaredCounts(review.body);
  if (error) return blocked(error);
  const all = [...review.body.matchAll(ALL)];
  if (all.length === 0) {
    return review.body.includes("dod-guard:review-pr all-findings=")
      ? blocked("The formal review all-findings marker is malformed.")
      : legacyCoverage(review, counts);
  }
  return allCoverage(review, counts, all);
}

function noFormalReview(reviews) {
  const malformed = reviews.some((review) => String(review?.body ?? "").includes("<!-- dod-guard:review-pr head="));
  return malformed ? blocked("The formal review marker could not be verified.") : { state: "none" };
}

// 'none' is a PR with no formal review; manual completion remains unchanged.
export function reviewCoverage(reviews) {
  const formal = reviews.filter((review) => typeof review?.body === "string" && MARKER.test(review.body));
  if (formal.length === 0) return noFormalReview(reviews);
  if (formal.length !== 1) return blocked("More than one formal review is present; do not merge.");
  return contractFor(formal[0]);
}

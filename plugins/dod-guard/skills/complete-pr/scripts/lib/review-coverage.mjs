import { reviewCoverage, verifyReviewCoverage } from "../../../review-pr/scripts/lib/review-coverage.mjs";
import { stop } from "./completion-error.mjs";
import { ghJson, githubResponseError } from "./gh-runner.mjs";

function pages(endpoint, commandRunner) {
  const { data } = ghJson(["api", "--paginate", "--slurp", endpoint], [0], commandRunner);
  if (!Array.isArray(data) || data.length === 0 || !data.every(Array.isArray)) {
    throw githubResponseError(endpoint, "complete paginated arrays");
  }
  return data.flat();
}

// Read the formal review and all numbered root comments. Legacy or no-review
// routes keep their prior behavior except an explicitly unthreaded finding.
export function readReviewCoverage(repository, pullNumber, commandRunner) {
  const endpoint = `repos/${repository}/pulls/${pullNumber}`;
  const reviews = pages(`${endpoint}/reviews?per_page=100`, commandRunner);
  const contract = reviewCoverage(reviews);
  if (!["verify", "verify-legacy", "verify-legacy-reconciled"].includes(contract.state)) return contract;
  const comments = pages(`${endpoint}/comments?per_page=100`, commandRunner);
  return verifyReviewCoverage(contract, comments);
}

export async function requireReviewCoverage(client, pullNumber, requireFormal = false) {
  const coverage = await client.getReviewCoverage(pullNumber);
  if (requireFormal && coverage?.state === "none") {
    stop("missing_original_review", "Squash requires the original formal review.");
  }
  if (requireFormal && coverage?.state !== "complete") {
    stop(
      "incomplete-review-findings",
      coverage?.reason ?? "Squash requires verified complete original review finding coverage.",
    );
  }
  if (!["none", "legacy", "complete"].includes(coverage?.state)) {
    stop("incomplete-review-findings", coverage?.reason ?? "Original review finding coverage could not be verified.");
  }
}

// The closing-issue checks before and after the merge. Both count only the closing issues of the pull request's
// own repository: the linked-issue read names another repository's issue as skipped and never reads it.
import { stop } from "./completion-error.mjs";
import { severalIssuesText } from "./several-issues.mjs";

const NO_LINKED_ISSUE_NOTE =
  " A pull request deliberately opened without a backlog issue can pass --no-linked-issue instead.";

function missingClosingIssueMessage(pullNumber) {
  return (
    `Pull request #${pullNumber} closes no issue of its own repository. complete-pr cannot finish a partial ` +
    'delivery. Add "Closes #<parent>" to the pull request body, or split the undelivered scope into its own issue ' +
    `and narrow the parent so this pull request delivers all of it.${NO_LINKED_ISSUE_NOTE}`
  );
}

// A merge cannot be undone, so a pull request that closes no issue to record must stop before the first mutation,
// unless the caller said this pull request has no issue to close. The ordinary route also stops here when the pull
// request closes several issues, so the refusal never depends on the caller having run ordinary-proof.mjs first.
async function requireClosingIssue(client, pullNumber, options = {}) {
  if (options.noLinkedIssue) {
    return;
  }
  const { linkedIssues } = await client.getLinkedIssues(pullNumber);
  if (linkedIssues.length === 0) {
    stop("missing_linked_issue", missingClosingIssueMessage(pullNumber));
  }
  if (options.completion?.ordinary && linkedIssues.length > 1) {
    const numbers = linkedIssues.map(({ number }) => number);
    stop("several_linked_issues", `Pull request #${pullNumber} ${severalIssuesText(numbers, client.repository)}`);
  }
}

// Returns the closing issues once every one of the pull request's own repository reads closed, with the skipped
// issues of other repositories. With no issue of its own to close, the caller must have said so.
async function confirmClosedIssues(client, pullNumber, options) {
  for (let attempt = 0; attempt < options.issuePollLimit; attempt += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: Linked issue closure is eventually consistent after merge.
    const closing = await client.getLinkedIssues(pullNumber);
    if (closing.linkedIssues.length === 0) {
      if (options.noLinkedIssue) {
        return closing;
      }
      stop(
        "missing_linked_issue",
        `The merged pull request closes no issue of its own repository.${NO_LINKED_ISSUE_NOTE}`,
      );
    }
    if (closing.linkedIssues.every((issue) => issue.state === "CLOSED")) {
      return closing;
    }
    await client.wait(options.pollMs);
  }

  stop("linked_issue_open", "A linked closing issue remained open after the pull request merged.");
}

export { confirmClosedIssues, requireClosingIssue };

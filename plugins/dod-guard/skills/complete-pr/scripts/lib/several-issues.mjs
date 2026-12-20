// The wording of the one-closing-issue rule of the ordinary route. The proof (ordinary-proof.mjs) and the merge
// helper (closing-issue-gate.mjs) both refuse a pull request that closes several issues, so they share this text.
// submit-draft-pr and the ordinary path in standards/project-workflow.md say the same, so the reader meets one
// rule before the merge and at it.
const WAYS_OUT = [
  "Split it so each issue gets its own pull request.",
  "When one change has to deliver them all, keep the closing line of one issue",
  "and close the others by hand after the merge.",
].join(" ");

// "#1, #2 and #3": the refusal names each issue, so the reader need not work out which ones the pull request closes.
function listIssues(issues) {
  const refs = issues.map((number) => `#${number}`);
  const last = refs.pop();
  if (refs.length === 0) {
    return last ?? "";
  }
  return `${refs.join(", ")} and ${last}`;
}

// The text after "pull request #N" for a pull request that closes the given issue numbers of its own repository.
function severalIssuesText(issues, repository) {
  return `closes ${listIssues(issues)} in ${repository}, and a pull request may close only one issue. ${WAYS_OUT}`;
}

export { severalIssuesText };

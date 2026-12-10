// Reads the checks an issue body lists as pending exact-head CI under `## Verification`, which only
// the pull request's own CI can run, as the entries the handoff's remainder line names them with:
// one per `Pending exact-head CI: <check>` line, in body order. Pure.
import { markdownSection, markedLines } from "./acceptance-criteria.mjs";

// ASSUMPTION: words may stand between "CI" and the colon, because refinement has written
// "Pending exact-head CI, outside the matrix: <check>". The colon that ends them is the first one
// before a space, so a name such as `dod-guard:next-ticket` among those words does not.
const PENDING_LINE = /^\s*(?:-\s+)?Pending exact-head CI\b.*?:\s+(\S.*)$/;

// The text after the colon of one `Pending exact-head CI` line, or undefined for any other line.
// complete-pr reads the pull request description's copies of the lines with it too.
function pendingCiText(line) {
  return PENDING_LINE.exec(line)?.[1].trimEnd();
}

// ASSUMPTION: a fenced line is an example, as the other issue body readers take it.
function pendingCiChecks(body) {
  return markedLines(markdownSection(body, "Verification"))
    .filter((line) => !line.fenced)
    .map((line) => pendingCiText(line.text))
    .filter(Boolean);
}

function pendingCiEntries(body) {
  return pendingCiChecks(body).map((check) => `pending exact-head CI: ${check}`);
}

export { pendingCiChecks, pendingCiEntries, pendingCiText };

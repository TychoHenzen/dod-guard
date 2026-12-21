// Reads the checks an issue body lists as pending exact-head CI under `## Verification`, which only
// the pull request's own CI can run, as the entries the handoff's remainder line names them with:
// one per `Pending exact-head CI: <check>` line, in body order. Pure.
import { markdownSection, markedLines, sectionBounds } from "./acceptance-criteria.mjs";

// ASSUMPTION: words may stand between "CI" and the colon, because refinement has written
// "Pending exact-head CI, outside the matrix: <check>". The colon that ends them is the first one
// before a space, so a name such as `dod-guard:next-ticket` among those words does not.
const PENDING_LINE = /^\s*(?:-\s+)?Pending exact-head CI\b.*?:\s+(\S.*)$/;
const HEADING_MARK = "## ";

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

function headingAbove(marked, at) {
  const heading = marked.slice(0, at).findLast((line) => !line.fenced && line.text.startsWith(HEADING_MARK));
  if (heading) {
    return `under ${heading.text.slice(HEADING_MARK.length).trim()}`;
  }
  return "before the first ## heading";
}

// One entry per pending CI line that pendingCiChecks does not read, because it sits outside the
// section that reader takes. The handoff would otherwise never name that check.
function misplacedPendingCiRemainder(body) {
  const marked = markedLines(body);
  const read = sectionBounds(marked, "Verification") ?? { start: -1, end: -1 };
  return marked.flatMap((line, at) => {
    if (line.fenced || (at > read.start && at < read.end) || !pendingCiText(line.text)) {
      return [];
    }
    const where = `sits ${headingAbove(marked, at)}, where the handoff does not read it`;
    return [`pending CI line "${line.text.trim()}" ${where}; move it under Verification`];
  });
}

export { misplacedPendingCiRemainder, pendingCiChecks, pendingCiEntries, pendingCiText };

// Reads the checks an issue body lists as pending exact-head CI under `## Verification`, which only
// the pull request's own CI can run, as the entries the handoff's remainder line names them with:
// one per `Pending exact-head CI: <check>` line, in body order. Pure.
import { markdownSection, markedLines } from "./acceptance-criteria.mjs";

// ASSUMPTION: words may stand between "CI" and the colon, because refinement has written
// "Pending exact-head CI, outside the matrix: <check>". The colon that ends them is the first one
// before a space, so a name such as `dod-guard:next-ticket` among those words does not.
const PENDING_LINE = /^\s*(?:-\s+)?Pending exact-head CI\b.*?:\s+(\S.*)$/;

// ASSUMPTION: a fenced line is an example, as the other issue body readers take it.
function pendingCiEntries(body) {
  return markedLines(markdownSection(body, "Verification"))
    .filter((line) => !line.fenced)
    .map((line) => PENDING_LINE.exec(line.text)?.[1].trimEnd())
    .filter(Boolean)
    .map((check) => `pending exact-head CI: ${check}`);
}

export { pendingCiEntries };

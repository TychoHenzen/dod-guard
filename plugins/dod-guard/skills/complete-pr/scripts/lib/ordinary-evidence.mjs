// What sorts a ticket onto the structured path, and what an ordinary-path pull request must show before
// it merges or records its delivery. standards/project-workflow.md defines both paths. Every function
// here is pure: the callers read GitHub and pass the issue, its comments and the pull request in.
import { markdownSection, markedLines } from "../../../../lib/acceptance-criteria.mjs";
import { HANDOFF_HEADING } from "../../../../lib/comment-rules.mjs";
import { JSON_RECORDS, subsections, TEXT_RECORDS } from "../../../../lib/record-readers.mjs";
import { acceptanceGaps } from "./ordinary-criteria.mjs";

// The same seven records handoff-proof.mjs reads from the issue body.
const STRUCTURED_RECORDS = [...TEXT_RECORDS, ...JSON_RECORDS];
const STEP_PLAN_HEADING = "## Step plan:";
const ORDINARY_DECLARATION = "- Handoff: none, ordinary path";

function structuredRecordMarkers(live) {
  const notes = markdownSection(live.issue?.body ?? "", "Implementation notes");
  return STRUCTURED_RECORDS.filter((name) => subsections(notes, name).length > 0).map(
    (name) => `issue #${live.issueNumber} holds structured record ${name}`,
  );
}

// ASSUMPTION: a comment counts as a handoff or a step plan only when its trimmed body starts with the
// heading, as the structured path writes them; a quoted heading mid-body does not count. Any author
// counts, so a structured comment never lets a ticket pass as ordinary.
function startsWith(comment, heading) {
  return String(comment?.body ?? "")
    .trimStart()
    .startsWith(heading);
}

const COMMENT_MARKERS = [
  [HANDOFF_HEADING, "has an implementation handoff comment"],
  [STEP_PLAN_HEADING, "has a step plan comment"],
];

function commentMarkers(live) {
  const comments = Array.isArray(live.comments) ? live.comments : [];
  return COMMENT_MARKERS.filter(([heading]) => comments.some((comment) => startsWith(comment, heading))).map(
    ([, tail]) => `issue #${live.issueNumber} ${tail}`,
  );
}

// Every structured record or comment the issue carries. An empty list means the ticket is unstructured:
// a legacy ticket, or one on the ordinary path.
function structuredMarkers(live) {
  return [...structuredRecordMarkers(live), ...commentMarkers(live)];
}

// The ordinary path delivers one issue with no children. A missing count fails closed, because GitHub
// returns sub_issues_summary on every issue read.
function subIssueReasons(live) {
  const total = live.issue?.sub_issues_summary?.total;
  if (!Number.isInteger(total)) {
    return [`issue #${live.issueNumber} sub-issue count is unreadable`];
  }
  return total > 0 ? [`issue #${live.issueNumber} has ${total} sub-issues`] : [];
}

// A declaration inside a code block does not count.
function declarationReasons(live) {
  const convergence = markedLines(markdownSection(live.pull?.body ?? "", "Convergence"));
  const declared = convergence.some((line) => !line.fenced && line.text.trim().startsWith(ORDINARY_DECLARATION));
  return declared ? [] : [`pull request #${live.pullNumber} ## Convergence does not declare "${ORDINARY_DECLARATION}"`];
}

// Every reason an unstructured ticket's pull request does not show ordinary-path evidence. An empty list
// means it declares the ordinary path and checks the issue's whole acceptance checklist.
function ordinaryEvidenceReasons(live) {
  return [...subIssueReasons(live), ...declarationReasons(live), ...acceptanceGaps(live)];
}

export { ORDINARY_DECLARATION, ordinaryEvidenceReasons, structuredMarkers };

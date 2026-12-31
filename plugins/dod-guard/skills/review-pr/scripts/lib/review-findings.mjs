import { requireCap } from "../../../../lib/github-text.mjs";
import { anchoredThreads } from "./anchor-findings.mjs";
import { splitFixThreads } from "./fix-threads.mjs";
import { groupBy } from "./group-by.mjs";
import { mergedFindings } from "./merge-groups.mjs";
import { requireMergeOutput } from "./merge-output.mjs";
import { regenerate } from "./regenerated-inputs.mjs";
import { requirePostableBody, reviewBody } from "./review-body.mjs";
import { scannerFinding } from "./scanner-findings.mjs";
import { splitRulings } from "./scanner-rulings.mjs";
import { fileMarker, findingMarker, widestLabelled } from "./visible-ids.mjs";

// Every kept finding is actionable; severity ranks urgency, not eligibility.
function recommendationFor(severities) {
  if (severities.includes("BLOCKER")) {
    return "BLOCK";
  }
  if (severities.length > 0) {
    return "REQUEST_CHANGES";
  }
  return "APPROVE";
}

function countSeverities(findings) {
  const counts = { BLOCKER: 0, MAJOR: 0, MINOR: 0 };
  for (const finding of findings) {
    counts[finding.severity] += 1;
  }
  return counts;
}

// The build regenerates the slots and both id sets instead of trusting lists
// the planner or the merge pass returns, then checks the pass output against
// them before anything is built.
function checkedInputs(input) {
  const { judged, scanner, ...regenerated } = regenerate(input);
  requireMergeOutput(input.merge, { judged, scanner, plan: input.plan });
  return { ...regenerated, judged, ...splitRulings(input.merge.scanner, scanner, input.plan) };
}

// Only kept violations reach scannerFinding, so a dropped one never sets a
// file's severity or shows in the counts.
function reviewFindings({ judged, kept, changedLines }, merge) {
  const groups = [...groupBy(kept, "file")].flatMap(([file, group]) => {
    const chunks = [];
    for (let start = 0; start < group.length; start += 5) {
      chunks.push(scannerFinding(file, group.slice(start, start + 5), changedLines));
    }
    return chunks;
  });
  return [...mergedFindings(merge.groups, judged), ...groups];
}

// Each field is clipped before the body is built, so the check only fires when
// a template changes. It measures the comment with the GH-<id> the label step
// adds after the post, so the edited comment fits too.
function inlineComments(blocking) {
  return blocking.map(({ anchored, body }) => {
    requireCap("reviewComment", widestLabelled(body), `The inline comment on ${anchored.path}:${anchored.line}`);
    return { ...anchored, body };
  });
}

const onLine = ({ anchored }) => anchored.subject !== "file";

// A thread on a whole file goes out as its own comment after the review, with a marker that ties it to this head.
function fileComments(blocking, headSha) {
  return blocking.map(({ anchored, body }) => {
    const marked = `${body.trimEnd()}\n\n${fileMarker(headSha)}`;
    requireCap("reviewComment", widestLabelled(marked), `The whole-file comment on ${anchored.path}`);
    return { commit_id: headSha, path: anchored.path, subject_type: "file", body: marked };
  });
}

function numberedThreads(checked, threads, headSha) {
  return anchoredThreads(checked, threads).map((thread, index) => ({
    ...thread,
    body: `${thread.body.trimEnd()}\n\n${findingMarker(headSha, index + 1)}`,
  }));
}

function buildReview(input) {
  const checked = checkedInputs(input);
  const findings = reviewFindings(checked, input.merge);
  // Every original finding receives a thread and its own stable ordinal.
  const { threads, deferred } = splitFixThreads(findings);
  const recommendation = recommendationFor(threads.map((finding) => finding.severity));
  const counts = countSeverities(findings);
  const body = reviewBody({
    headSha: input.headSha,
    recommendation,
    counts,
    threads: threads.length,
    unchanged: checked.unchanged,
  });
  const placed = numberedThreads(checked, threads, input.headSha);
  const payload = {
    commit_id: input.headSha,
    event: "COMMENT",
    body: requirePostableBody(body),
    comments: inlineComments(placed.filter(onLine)),
  };
  const wholeFile = fileComments(
    placed.filter((thread) => !onLine(thread)),
    input.headSha,
  );
  return { recommendation, counts, deferred: deferred.length, payload, fileComments: wholeFile };
}

export { buildReview };

// Plans which issues to close from a queue snapshot the caller already read.
// Pure: it reads no provider and writes nothing. Each close rule and the Done repairs have their
// own module; this one orders them and adds the unverified-close and delivery reports.

import { issueFor, itemFor, itemStatus } from "../../../../lib/closure-index.mjs";
import { bodyOnlyClose } from "./closure-body-only.mjs";
import { createContext } from "./closure-context.mjs";
import { isOpen } from "./closure-delivery.mjs";
import { closureEvidence } from "./closure-evidence.mjs";
import { addHold, admitClose, holdSummary, planned } from "./closure-holds.mjs";
import { planHierarchy } from "./closure-plan-hierarchy.mjs";
import { planReplacedOriginal, replacedOriginals } from "./closure-plan-originals.mjs";
import { statusRepairs } from "./closure-plan-repairs.mjs";
import { replacementProof } from "./closure-replacement-proof.mjs";
import { walkParents } from "./closure-walk.mjs";

function closedOrDone(context, number) {
  return !isOpen(issueFor(context.index, number)) || itemStatus(itemFor(context.index, number)) === "Done";
}

// An owner's not_planned hand close (an abandon or a fold) claims no delivery, so when it
// carries no evidence at all there is nothing to verify.
function ownerAbandoned(context, number, evidence) {
  const issue = issueFor(context.index, number);
  return evidence.unclaimed && issue?.state === "closed" && issue.state_reason === "not_planned";
}

// Closed or Done records whose close has no verified evidence are reported
// only: reopening or editing them would override an owner's decision. A
// helper-made not_planned close, a malformed completion record, or a supersedes
// root still claims something, so those are judged as before.
function unverifiedReport(context, number) {
  if (planned(context, number) || !closedOrDone(context, number)) {
    return null;
  }
  const evidence = closureEvidence(context, number);
  if (evidence.verified || ownerAbandoned(context, number, evidence)) {
    return null;
  }
  return { issue: number, kind: "unverified-closed", missing: evidence.missing };
}

function unverifiedClosed(context) {
  const reports = [];
  for (const number of context.index.order) {
    const report = unverifiedReport(context, number);
    if (report !== null) {
      reports.push(report);
    }
  }
  return reports;
}

function deliverySummaries(context) {
  // An archived root is judged for the original it holds, and the summary never reports it.
  const listed = [...context.roots.keys()].filter((root) => issueFor(context.index, root) !== null);
  return listed.map((root) => {
    const { status, record, reasons } = replacementProof(context, root, new Set());
    return {
      root,
      status,
      pullRequest: record?.pullRequest ?? null,
      mergeCommit: record?.mergeCommit ?? null,
      reasons,
    };
  });
}

// options.hierarchy names one issue that refinement asks to close as a pure
// hierarchy record; without it the plan never closes an issue as not_planned.
function planClosures(snapshot, { hierarchy = null, bodyOnly = null } = {}) {
  const context = createContext(snapshot);
  if (bodyOnly !== null) {
    const result = bodyOnlyClose(context, bodyOnly);
    if (context.holds.some((hold) => hold.issue === null))
      result.error = "body-only closure refused: global snapshot hold";
    if (result.error) addHold(context, result.number, [result.error]);
    else if (result.close) admitClose(context, result.close);
    return {
      repository: context.index.repository,
      holdSummary: holdSummary(context.holds),
      closes: context.closes,
      statusRepairs: result.error ? [] : statusRepairs(context).filter((entry) => entry.issue === result.number),
      holds: context.holds,
      reports: unverifiedClosed(context),
      deliveries: deliverySummaries(context),
    };
  }
  for (const original of replacedOriginals(context)) {
    planReplacedOriginal(context, original);
  }
  if (hierarchy !== null && !planned(context, hierarchy)) {
    planHierarchy(context, hierarchy);
  }
  walkParents(context);
  return {
    repository: context.index.repository,
    holdSummary: holdSummary(context.holds),
    closes: context.closes,
    statusRepairs: statusRepairs(context),
    holds: context.holds,
    reports: unverifiedClosed(context),
    deliveries: deliverySummaries(context),
  };
}

export { planClosures };

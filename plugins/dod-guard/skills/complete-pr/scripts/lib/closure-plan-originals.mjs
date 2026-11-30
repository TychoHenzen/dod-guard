// The replaced-original rule: an open original that exactly one root supersedes
// closes as completed once that root's delivery is verified.

import { issueFor, itemFor } from "../../../../lib/closure-index.mjs";
import { isOpen } from "./closure-delivery.mjs";
import { addHold, admitClose } from "./closure-holds.mjs";
import { renderClosureEvidence } from "./closure-records.mjs";

function rootReasons(context, original) {
  const roots = context.rootsOf(original);
  if (roots.length > 1) return [`superseded by more than one root: ${roots.map((root) => `#${root}`).join(", ")}`];
  const judged = context.delivery(roots[0]);
  if (judged.status === "verified") return [];
  return judged.reasons.map((reason) => `root #${roots[0]} ${judged.status}: ${reason}`);
}

function originalHold(context, original) {
  const issue = issueFor(context.index, original);
  if (!issue) return [`issue #${original} readback missing`];
  if (!isOpen(issue)) return null;
  const reasons = rootReasons(context, original);
  if (reasons.length > 0) return reasons;
  return itemFor(context.index, original)?.id ? [] : [`Project item #${original} missing`];
}

function planReplacedOriginal(context, root, original) {
  if (context.closes.some((close) => close.issue === original)) return;
  const reasons = originalHold(context, original);
  if (reasons === null) return;
  if (reasons.length > 0) {
    addHold(context, original, reasons);
    return;
  }
  const { record } = context.delivery(root);
  const evidence = [
    `Superseded by #${root}, delivered by pull request #${record.pullRequest} at merge commit ${record.mergeCommit}.`,
    `The completion evidence on #${root} matches the live pull request readback, and the queue ` +
      `decision for #${root} is complete.`,
  ];
  admitClose(context, {
    issue: original,
    itemId: itemFor(context.index, original).id,
    stateReason: "completed",
    rule: "replaced-original",
    root,
    pullRequest: record.pullRequest,
    mergeCommit: record.mergeCommit,
    trustedHeadSha: record.trustedHeadSha,
    comment: renderClosureEvidence({ issue: original, stateReason: "completed", evidence }),
  });
}

export { planReplacedOriginal };

// The hierarchy rule: refinement names one pure hierarchy record, closed as
// not_planned once nothing outside its sub-issues is left.

import { childNumbers, issueFor, itemFor } from "../../../../lib/closure-index.mjs";
import { isOpen } from "./closure-delivery.mjs";
import { hierarchyReasons } from "./closure-evidence.mjs";
import { addHold, admitClose } from "./closure-holds.mjs";
import { renderClosureEvidence } from "./closure-records.mjs";

function hierarchyHold(context, number) {
  const issue = issueFor(context.index, number);
  const reasons = issue && !isOpen(issue) ? ["issue is already closed"] : hierarchyReasons(context, number);
  if (issue && !itemFor(context.index, number)?.id) reasons.push(`Project item #${number} missing`);
  return reasons;
}

function hierarchyEvidence(context, children) {
  const moved = children.flatMap((child) => context.rootsOf(child).map((root) => `#${root} (for #${child})`));
  return [
    "Pure hierarchy record: no linked pull request and no unchecked acceptance criterion outside a sub-issue.",
    moved.length > 0
      ? `Delivery moved to replacement roots: ${moved.join(", ")}.`
      : "Every sub-issue is closed with verified evidence.",
  ];
}

function planHierarchy(context, number) {
  const reasons = hierarchyHold(context, number);
  if (reasons.length > 0) {
    addHold(context, number, reasons);
    return;
  }
  const children = childNumbers(context.index, number);
  const evidence = hierarchyEvidence(context, children);
  admitClose(context, {
    issue: number,
    itemId: itemFor(context.index, number).id,
    stateReason: "not_planned",
    rule: "hierarchy",
    children,
    comment: renderClosureEvidence({ issue: number, stateReason: "not_planned", evidence }),
  });
}

export { planHierarchy };

// Settles one open, unplanned parent that a parent walk reaches: holds it with its reasons, or plans its close.
import { childNumbers, issueFor, itemFor } from "../../../../lib/closure-index.mjs";
import { parentReasons } from "./closure-evidence.mjs";
import { admitClose } from "./closure-holds.mjs";
import { renderClosureEvidence } from "./closure-records.mjs";

function parentClose(context, parent) {
  const children = childNumbers(context.index, parent);
  const evidence = [
    "Every sub-issue is closed with verified evidence or superseded by a verified root: " +
      `${children.map((child) => `#${child}`).join(", ")}.`,
    "No open linked pull request and no unchecked acceptance criterion outside a sub-issue remain.",
  ];
  return {
    issue: parent,
    itemId: itemFor(context.index, parent).id,
    stateReason: "completed",
    rule: "parent",
    children,
    comment: renderClosureEvidence({ issue: parent, stateReason: "completed", evidence }),
  };
}

function holdParent(state, parent, reasons) {
  state.reasonHeld.add(parent);
  state.holds.push({ issue: parent, reasons });
}

// Returns the parent to continue from when this walk closed it, or null when the walk stops here.
// `state` is the walk pass's: its context, the holds it found, and the parents it reason-held.
function settleParent(state, parent) {
  const { context } = state;
  const reasons = parentReasons(context, parent);
  if (issueFor(context.index, parent) && !itemFor(context.index, parent)?.id) {
    reasons.push(`Project item #${parent} missing`);
  }
  if (reasons.length > 0) {
    holdParent(state, parent, reasons);
    return null;
  }
  if (!admitClose(context, parentClose(context, parent))) {
    state.reasonHeld.add(parent);
    return null;
  }
  return parent;
}

export { settleParent };

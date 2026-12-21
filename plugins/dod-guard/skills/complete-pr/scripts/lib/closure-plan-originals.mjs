// The replaced-original rule: an open original closes as completed once the delivery of every
// root whose supersedes record names it is verified. An original split into several replacements
// is held until the last one is verified, and its hold names each replacement that is not. An
// original is also held while a supersedes record that cannot be read spells its number.

import { issueFor, itemFor } from "../../../../lib/closure-index.mjs";
import { isOpen } from "./closure-delivery.mjs";
import { addHold, admitClose } from "./closure-holds.mjs";
import { renderClosureEvidence } from "./closure-records.mjs";

function rootReasons(context, roots) {
  return roots.flatMap((root) => {
    const judged = context.delivery(root);
    if (judged.status === "verified") {
      return [];
    }
    return judged.reasons.map((reason) => `root #${root} ${judged.status}: ${reason}`);
  });
}

// A root whose record cannot be read but spells this original's number may name it, and its
// delivery cannot be judged against a record that does not read.
function unreadableReasons(context, original) {
  return context
    .unreadableRootsOf(original)
    .map((root) => `root #${root} may also name #${original}: its supersedes record cannot be read`);
}

function originalHold(context, original, roots) {
  const issue = issueFor(context.index, original);
  if (!issue) {
    // A closed original the Project has archived has no record and nothing left to close.
    if (context.archivedClosed.has(original)) {
      return null;
    }
    return [`issue #${original} readback missing`];
  }
  if (!isOpen(issue)) {
    return null;
  }
  const reasons = [...rootReasons(context, roots), ...unreadableReasons(context, original)];
  if (reasons.length > 0) {
    return reasons;
  }
  if (itemFor(context.index, original)?.id) {
    return [];
  }
  return [`Project item #${original} missing`];
}

function issueList(numbers) {
  const named = numbers.map((number) => `#${number}`);
  if (named.length === 1) {
    return named[0];
  }
  return `${named.slice(0, -1).join(", ")} and ${named.at(-1)}`;
}

function rootEvidence(deliveries) {
  const named = issueList(deliveries.map(({ root }) => root));
  return [
    ...deliveries.map(
      ({ root, pullRequest, mergeCommit }) =>
        `Superseded by #${root}, delivered by pull request #${pullRequest} at merge commit ${mergeCommit}.`,
    ),
    `The completion evidence on ${named} matches the live pull request readback, and the queue ` +
      `decision for ${named} is complete.`,
  ];
}

function planReplacedOriginal(context, original) {
  const roots = context.rootsOf(original);
  const reasons = originalHold(context, original, roots);
  if (reasons === null) {
    return;
  }
  if (reasons.length > 0) {
    addHold(context, original, reasons);
    return;
  }
  const deliveries = roots.map((root) => {
    const { pullRequest, mergeCommit, trustedHeadSha } = context.delivery(root).record;
    return { root, pullRequest, mergeCommit, trustedHeadSha };
  });
  admitClose(context, {
    issue: original,
    itemId: itemFor(context.index, original).id,
    stateReason: "completed",
    rule: "replaced-original",
    roots: deliveries,
    comment: renderClosureEvidence({ issue: original, stateReason: "completed", evidence: rootEvidence(deliveries) }),
  });
}

// Each original once, in the order its first root names it.
function replacedOriginals(context) {
  return [...new Set([...context.roots.values()].flat())];
}

export { planReplacedOriginal, replacedOriginals };

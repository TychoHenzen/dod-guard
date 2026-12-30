// A replacement may itself have been split. Never invent a direct PR for it:
// retain the guarded intermediate closure and re-verify all of its leaf deliveries.
import { issueFor, itemFor, itemStatus } from "../../../../lib/closure-index.mjs";
import { parseCompletionRecord, recordComments } from "./closure-records.mjs";

function refused(reason) {
  return { status: "unverified", reasons: [reason], deliveries: [], splits: [] };
}

function directProof(context, root) {
  const judged = context.delivery(root);
  if (judged.status !== "verified") return { ...judged, deliveries: [], splits: [] };
  const { pullRequest, mergeCommit, trustedHeadSha } = judged.record;
  return { ...judged, deliveries: [{ root, pullRequest, mergeCommit, trustedHeadSha }], splits: [] };
}

function recordedRoots(body) {
  const lines = body.split(/\r?\n/);
  const explicit = lines.filter((line) => line.startsWith("- Direct replacements: "));
  if (explicit.length > 1) return [];
  if (explicit.length === 1) return [...explicit[0].matchAll(/#(\d+)/g)].map(([, n]) => Number(n));
  return lines.flatMap((line) => {
    const match = /^- Superseded by #(\d+),/.exec(line);
    return match ? [Number(match[1])] : [];
  });
}

function sameRoots(recorded, current) {
  return (
    recorded.length === current.length &&
    new Set(recorded).size === current.length &&
    current.every((root) => recorded.includes(root))
  );
}

function closureClaim(issue, root, children) {
  const records = recordComments(issue.comments, "closure");
  if (records.length !== 1) return refused("nested split requires exactly one closure evidence record");
  const body = records[0].body;
  if (!body.split(/\r?\n/).includes(`Closed #${root} as \`completed\`.`) || !sameRoots(recordedRoots(body), children)) {
    return refused("nested split closure evidence does not name its current replacements");
  }
  const direct = parseCompletionRecord(issue.comments);
  if (direct.error || direct.record) return refused("nested split also has conflicting direct completion evidence");
  return { closureBody: body };
}

function splitClaim(context, root, children) {
  const issue = issueFor(context.index, root);
  if (issue?.state !== "closed" || issue.state_reason !== "completed") {
    return refused("nested split is not closed as completed");
  }
  const item = itemFor(context.index, root);
  if (!item?.id || itemStatus(item) !== "Done") return refused("nested split Project item is not Done");
  const held = context.holds.find(({ issue }) => issue === root);
  if (held) return refused(`nested split is held: ${held.reasons.join("; ")}`);
  return closureClaim(issue, root, children);
}

function replacementProof(context, root, seen) {
  if (seen.has(root)) return refused("replacement relationship cycle");
  const children = context.rootsOf(root);
  const unreadable = context.unreadableRootsOf(root);
  if (unreadable.length > 0)
    return refused(`unreadable replacement root(s) ${unreadable.map((n) => `#${n}`).join(", ")}`);
  if (children.length === 0) return directProof(context, root);
  return proveSplit(context, { root, seen, children });
}

function proveSplit(context, { root, seen, children }) {
  const claim = splitClaim(context, root, children);
  if (!claim.closureBody) return claim;
  const proof = proveRoots(context, children, new Set([...seen, root]));
  if (proof.reasons.length > 0) return { status: "unverified", ...proof };
  const split = {
    root,
    original: [...seen].at(-1),
    replacements: children,
    closureBody: claim.closureBody,
    itemId: itemFor(context.index, root).id,
  };
  return { status: "verified", ...proof, splits: [split, ...proof.splits] };
}

function uniqueBy(entries, key) {
  return [...new Map(entries.map((entry) => [key(entry), entry])).values()];
}

function proveRoots(context, roots, seen) {
  const judged = roots.map((root) => [root, replacementProof(context, root, seen)]);
  return {
    reasons: judged.flatMap(([root, value]) =>
      value.reasons.map((reason) => `root #${root} ${value.status}: ${reason}`),
    ),
    deliveries: uniqueBy(
      judged.flatMap(([, value]) => value.deliveries),
      ({ root }) => root,
    ),
    splits: uniqueBy(
      judged.flatMap(([, value]) => value.splits),
      ({ root, original }) => `${root}:${original}`,
    ),
  };
}

export { proveRoots, replacementProof };

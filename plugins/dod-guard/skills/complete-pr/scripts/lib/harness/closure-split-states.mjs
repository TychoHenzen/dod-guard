// The replacements of split issue #777 as the split plan tests build them:
// each one is delivered, still open, or closed as not planned.
import { supersedesBody } from "./closure-bodies.mjs";
import { DELIVERIES } from "./closure-deliveries.mjs";
import { completionComment, issue, item, pull } from "./closure-entries.mjs";
import { openOriginalSnapshot } from "./closure-split.mjs";

const SPLIT = 777;
const FIRST_REPLACEMENT = 840;
const SECOND_REPLACEMENT = 841;
const REPLACEMENTS = [FIRST_REPLACEMENT, SECOND_REPLACEMENT];
// An open third replacement whose supersedes record names #777 but cannot be read.
const UNREADABLE_REPLACEMENT = 842;
// An open issue with no sub-issues that no replacement names.
const UNSPLIT = 900;

// How each replacement stands: merged with a verified completion record, still open in Todo with
// no pull request, or closed as not planned with no delivery.
const REPLACEMENT_STATES = {
  delivered: (root, body) => ({
    item: item(root, "Done", { linked: [DELIVERIES[root].pull] }),
    issue: issue(root, { state: "closed", body, comments: [completionComment(root)] }),
    pulls: [pull(root)],
  }),
  open: (root, body) => ({ item: item(root, "Todo"), issue: issue(root, { body }), pulls: [] }),
  notPlanned: (root, body) => ({
    item: item(root, "Done"),
    // biome-ignore lint/style/useNamingConvention: object keys mirror the GitHub REST field names.
    issue: { ...issue(root, { state: "closed", body }), state_reason: "not_planned" },
    pulls: [],
  }),
};

// Open #777 has no sub-issues and no parent. It was split into #840 and #841, and each names it in
// its supersedes record. `states` maps a replacement to a REPLACEMENT_STATES key; the default is
// delivered.
function splitSnapshot(states = {}) {
  const snapshot = openOriginalSnapshot(SPLIT);
  for (const root of REPLACEMENTS) {
    const made = REPLACEMENT_STATES[states[root] ?? "delivered"](root, supersedesBody([SPLIT]));
    snapshot.items.push(made.item);
    snapshot.issues.push(made.issue);
    snapshot.pullRequests.push(...made.pulls);
  }
  return snapshot;
}

export { REPLACEMENTS, SECOND_REPLACEMENT, SPLIT, splitSnapshot, UNREADABLE_REPLACEMENT, UNSPLIT };

// Snapshots of an open original that was split into replacements whose
// supersedes records name it. Each replacement is delivered, undelivered, or
// archived.
import { supersedesBody } from "./closure-bodies.mjs";
import { DELIVERIES, REPOSITORY } from "./closure-deliveries.mjs";
import { completionComment, issue, item, pull } from "./closure-entries.mjs";
import { recordedSnapshot } from "./closure-snapshots.mjs";

// The open original with no sub-issues, no parent and no pull request.
function openOriginalSnapshot(split) {
  return {
    repository: REPOSITORY,
    defaultBranch: "master",
    project: recordedSnapshot().project,
    items: [item(split, "Backlog")],
    issues: [issue(split)],
    pullRequests: [],
  };
}

// Closed with a verified completion record and its merged pull request.
function deliveredRoot(root, split) {
  return {
    item: item(root, "Done", { linked: [DELIVERIES[root].pull] }),
    issue: issue(root, {
      state: "closed",
      body: supersedesBody([split]),
      comments: [completionComment(root)],
    }),
    pulls: [pull(root)],
  };
}

// Closed as not planned with no delivery, so nothing verifies it.
function undeliveredRoot(root, split) {
  return {
    item: item(root, "Done"),
    // biome-ignore lint/style/useNamingConvention: object keys mirror the GitHub REST field names.
    issue: { ...issue(root, { state: "closed", body: supersedesBody([split]) }), state_reason: "not_planned" },
    pulls: [],
  };
}

function rootOf(root, split, delivered) {
  if (delivered.includes(root)) {
    return deliveredRoot(root, split);
  }
  return undeliveredRoot(root, split);
}

// The original split into `replacements`. A replacement listed in `delivered`
// is delivered, the rest are undelivered. Each one listed in `archived` sits
// under `archivedReplacements` and not in the snapshot's own lists.
function splitSnapshot({ split, replacements, delivered, archived }) {
  const snapshot = openOriginalSnapshot(split);
  const away = { items: [], issues: [], pullRequests: [] };
  const placeOf = (root) => [snapshot, away][Number(archived.includes(root))];
  for (const root of replacements) {
    const made = rootOf(root, split, delivered);
    const target = placeOf(root);
    target.items.push(made.item);
    target.issues.push(made.issue);
    target.pullRequests.push(...made.pulls);
  }
  if (archived.length > 0) {
    snapshot.archivedReplacements = away;
  }
  return snapshot;
}

export { openOriginalSnapshot, splitSnapshot };

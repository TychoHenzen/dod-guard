import { issue, item } from "./closure-entries.mjs";
import { recordedSnapshot } from "./closure-snapshots.mjs";

// Owner hand closes shaped like #684 (sub-issues #779-#782) and the childless #875: closed as
// stateReason with no supersedes root, completion record, or closure comment. options.parentOpen
// leaves #684 open on Backlog so the parent walk judges its closed sub-issues.
export function handClosed(stateReason, { parentOpen = false } = {}) {
  const snapshot = recordedSnapshot();
  const children = [779, 780, 781, 782];
  const closed = (entry) => Object.assign(entry, { state: "closed", state_reason: stateReason });
  const parent = issue(684, { children });
  if (!parentOpen) closed(parent);
  snapshot.items = [
    item(684, parentOpen ? "Backlog" : "Done"),
    ...children.map((child) => item(child, "Done", { parent: 684 })),
    item(875, "Done"),
  ];
  snapshot.issues = [parent, ...children.map((child) => closed(issue(child, { parent: 684 }))), closed(issue(875))];
  snapshot.pullRequests = [];
  return snapshot;
}

// An archived item contributes no record, while REST still names it as a sub-issue or a parent.
export function archive(snapshot, number) {
  snapshot.items = snapshot.items.filter((entry) => entry.content.number !== number);
  snapshot.issues = snapshot.issues.filter((entry) => entry.number !== number);
}

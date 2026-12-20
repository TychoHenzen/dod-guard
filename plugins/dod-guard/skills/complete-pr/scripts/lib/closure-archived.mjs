// The archived replacement roots of a snapshot. An archived root still holds the original it names
// until its delivery verifies, so the plan reads its supersedes record and judges its delivery like any
// other root's. The records come from `archivedReplacements`, which no other rule reads, so an archived
// issue is never closed, repaired or reported itself.
import { indexSnapshot } from "../../../../lib/closure-index.mjs";
import { supersedesRecords } from "../../../../lib/supersedes-record.mjs";

const NONE = Object.freeze({ roots: new Map(), unreadable: new Map(), numbers: new Set(), index: null });

// `roots` and `unreadable` are the archived issues' supersedes records, `numbers` the archived issues
// whose delivery is judged, and `index` the snapshot with those records added for that judgement.
function archivedRoots(snapshot) {
  const extra = snapshot?.archivedReplacements;
  if (!extra) {
    return NONE;
  }
  const own = indexSnapshot({ ...snapshot, items: extra.items, issues: extra.issues, pullRequests: [] });
  // A record that cannot be read still holds the originals its text spells, but it is no hold on the
  // archived issue itself, so the errors are left unread.
  const { roots, unreadable } = supersedesRecords(own);
  const index = indexSnapshot({
    ...snapshot,
    items: [...(snapshot.items ?? []), ...extra.items],
    issues: [...(snapshot.issues ?? []), ...extra.issues],
    pullRequests: [...(snapshot.pullRequests ?? []), ...extra.pullRequests],
  });
  return { roots, unreadable, numbers: new Set(own.order), index };
}

export { archivedRoots };

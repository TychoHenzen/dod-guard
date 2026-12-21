// The archived replacement roots of a snapshot. An archived root still holds the original it names
// until its delivery verifies, so the plan judges its delivery like any other root's. The items and
// pull requests come from `archivedReplacements`, and no close rule walks them, so an archived issue
// is never closed, repaired or reported through them.
import { indexSnapshot } from "../../../../lib/closure-index.mjs";

const NONE = Object.freeze({ numbers: new Set(), index: null });

// `numbers` are the archived issues whose delivery is judged, and `index` the snapshot with their
// records added for that judgement. A root that is also a listed issue's sub-issue has its issue
// record in the snapshot's own list, so only its item names it here.
function archivedRoots(snapshot) {
  const extra = snapshot?.archivedReplacements;
  if (!extra) {
    return NONE;
  }
  const index = indexSnapshot({
    ...snapshot,
    items: [...(snapshot.items ?? []), ...extra.items],
    issues: [...(snapshot.issues ?? []), ...extra.issues],
    pullRequests: [...(snapshot.pullRequests ?? []), ...extra.pullRequests],
  });
  const numbers = new Set([
    ...extra.items.map((item) => item.content.number),
    ...extra.issues.map(({ number }) => number),
  ]);
  return { numbers, index };
}

export { archivedRoots };

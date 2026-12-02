import { sameIdentity } from "./pr-gate-key.mjs";

// A finding that left one changed file and appeared in another with the same
// identity is moved code, not new debt. Each fixed finding absorbs at most one
// new one.
export function absorbMoves(total) {
  // Only a finding on a changed line can have moved; one on an unchanged line
  // was removed or added in place.
  const pool = total.resolved.filter((entry) => entry.hunk !== undefined);
  const taken = new Set();
  const fresh = [];
  const moved = [];
  for (const entry of total.fresh) {
    const source =
      entry.hunk === undefined
        ? undefined
        : pool.find(
            (pooled) => !taken.has(pooled) && sameIdentity(entry, pooled),
          );
    if (source === undefined) {
      fresh.push(entry.finding);
      continue;
    }
    taken.add(source);
    moved.push(entry.finding);
  }
  const resolved = total.resolved
    .filter((entry) => !taken.has(entry))
    .map((entry) => entry.finding);
  return { ...total, fresh, moved, resolved };
}

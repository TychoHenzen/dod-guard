// Pairs one changed file's findings at HEAD with the same file's findings at
// the merge base, through the diff between the two.

import { placeBase, placeHead } from "./pr-gate-anchor.mjs";
import { largestFirst, PASSES } from "./pr-gate-passes.mjs";

const byLine = (left, right) => left.finding.line - right.finding.line;

const placedBy = (place, hunks) => (finding) => ({
  finding,
  ...place(hunks, finding.line, finding.span),
});

// Walks the unpaired base entries in `order` and pairs each with the first
// unpaired head entry, largest first, that fits.
function matchPass(state, { fits, order = largestFirst }) {
  const open = (entry) => !state.paired.has(entry);
  for (const base of state.base.filter(open).sort(order)) {
    const head = state.head.find((entry) => open(entry) && fits(entry, base));
    if (head === undefined) continue;
    state.paired.add(head);
    state.paired.add(base);
    state.pairs.push([head.finding, base.finding]);
  }
}

/**
 * Pairs the findings of one file. `head` and `base` are its scanner findings
 * at each revision and `hunks` is its diff. Returns the paired findings as
 * `[headFinding, baseFinding]` and the unpaired ones as placed entries, which
 * carry the `line`, or the `hunk` and `text`, that move detection needs.
 */
export function pairFile({ head, base, hunks }) {
  const state = {
    head: head.map(placedBy(placeHead, hunks)).sort(largestFirst),
    base: base.map(placedBy(placeBase, hunks)),
    paired: new Set(),
    pairs: [],
  };
  for (const pass of PASSES) matchPass(state, pass);
  const unpaired = (entries) =>
    entries.filter((entry) => !state.paired.has(entry)).sort(byLine);
  return {
    pairs: state.pairs,
    fresh: unpaired(state.head),
    resolved: unpaired(state.base),
  };
}

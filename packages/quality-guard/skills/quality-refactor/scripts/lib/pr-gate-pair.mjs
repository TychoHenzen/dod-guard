// Pairs one changed file's findings at HEAD with the same file's findings at
// the merge base, through the diff between the two.

import { FILE_LEVEL_RULES } from "./finding-symbol.mjs";
import { placeBase, placeHead } from "./pr-gate-anchor.mjs";
import { findingKey, sameIdentity } from "./pr-gate-key.mjs";

const byLine = (left, right) => left.finding.line - right.finding.line;

const placedBy = (place, hunks) => (finding) => ({
  finding,
  ...place(hunks, finding.line),
});

const sameKey = (head, base) =>
  findingKey(head.finding) === findingKey(base.finding);

const sameSpot = (head, base) =>
  base.line !== undefined && head.line === base.line;

const sameHunk = (head, base) =>
  head.hunk !== undefined && head.hunk === base.hunk;

const fileLevel = (head, base) =>
  FILE_LEVEL_RULES.has(base.finding.rule) && sameKey(head, base);

const spotKey = (head, base) => sameSpot(head, base) && sameKey(head, base);

const spotRule = (head, base) =>
  sameSpot(head, base) &&
  head.finding.rule === base.finding.rule &&
  (head.finding.symbol ?? "") === (base.finding.symbol ?? "");

const hunkKey = (head, base) => sameHunk(head, base) && sameKey(head, base);

const movedHere = (head, base) =>
  head.hunk !== undefined &&
  base.hunk !== undefined &&
  sameIdentity(head, base);

// Strictest first, so a loose pass never takes what a strict one would claim.
// An unchanged line keeps its finding, and spotRule covers a changed message
// there, such as the reordered sites of a duplicate-block. A replaced line
// pairs inside its own hunk. No pass pairs by rank across the file, which
// would turn one inserted finding into a shift of every later one.
const PASSES = [fileLevel, spotKey, spotRule, hunkKey, movedHere];

// Walks the unpaired base entries and pairs each with the first unpaired head
// entry that fits.
function matchPass(state, fits) {
  const open = (entry) => !state.paired.has(entry);
  for (const base of state.base.filter(open)) {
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
    head: head.map(placedBy(placeHead, hunks)).sort(byLine),
    base: base.map(placedBy(placeBase, hunks)).sort(byLine),
    paired: new Set(),
    pairs: [],
  };
  for (const fits of PASSES) matchPass(state, fits);
  const open = (entry) => !state.paired.has(entry);
  return {
    pairs: state.pairs,
    fresh: state.head.filter(open),
    resolved: state.base.filter(open),
  };
}

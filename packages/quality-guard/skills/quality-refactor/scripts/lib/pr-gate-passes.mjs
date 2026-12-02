// Which placed findings of one file may pair, as passes tried in order.

import { FILE_LEVEL_RULES } from "./finding-symbol.mjs";
import { findingKey, sameIdentity } from "./pr-gate-key.mjs";
import { isWorse, rises } from "./pr-gate-severity.mjs";

const measure = (entry) => entry.finding.metric ?? 0;

export const largestFirst = (left, right) =>
  measure(right) - measure(left) || left.finding.line - right.finding.line;

const smallestFirst = (left, right) =>
  measure(left) - measure(right) || left.finding.line - right.finding.line;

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

const bordering = (edited, kept) =>
  edited.below !== undefined && edited.below === kept.line;

// A block's finding sits on its first line. Cutting that line, or adding one
// above it, changes that line on one side only.
const blockEdge = (head, base) =>
  sameKey(head, base) && (bordering(base, head) || bordering(head, base));

const movedHere = (head, base) =>
  head.hunk !== undefined &&
  base.hunk !== undefined &&
  sameIdentity(head, base);

// Replaced or moved lines. Equal text is the same finding. Next each base
// entry, smallest first, takes the largest head entry it covers, so growth
// shows only where nothing covers it. What did grow pairs without a higher
// severity where it can, so a new heavy finding does not hide behind a
// lighter one.
const changedPasses = (scope) => [
  { fits: (head, base) => scope(head, base) && head.text === base.text },
  {
    fits: (head, base) =>
      scope(head, base) && !isWorse(head.finding, base.finding),
    order: smallestFirst,
  },
  {
    fits: (head, base) =>
      scope(head, base) && !rises(head.finding, base.finding),
  },
  { fits: scope },
];

// Strictest first, so a loose pass never takes what a strict one would claim.
// spotRule pairs an unchanged line whose message changed (a duplicate-block's
// reordered sites). Never pair by rank across the file: one inserted finding
// would shift every later pair.
export const PASSES = [
  { fits: fileLevel },
  { fits: spotKey },
  { fits: spotRule },
  ...changedPasses(hunkKey),
  { fits: blockEdge },
  ...changedPasses(movedHere),
];

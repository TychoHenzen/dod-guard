// Identity of a finding across revisions, and grouping by it.

import { FILE_LEVEL_RULES } from "./finding-symbol.mjs";

/**
 * Line numbers and measured values move; the rule, the enclosing function
 * and the subject of the message do not. `symbol` is empty for a finding
 * outside any function.
 */
export function findingKey(violation) {
  const subject = violation.message.replaceAll(/\d+/g, "#");
  return `${violation.rule}|${violation.symbol ?? ""}|${subject}`;
}

// A file-level finding stays with its file, and a block that runs past its
// hunk (`below`) did not leave as a whole.
const rooted = (placed) =>
  FILE_LEVEL_RULES.has(placed.finding.rule) || placed.below !== undefined;

function mayMatch(left, right) {
  if (findingKey(left.finding) !== findingKey(right.finding)) return false;
  return !(rooted(left) || rooted(right));
}

/**
 * Whether two placed findings (`{ finding, hunk, text }`) are one finding
 * that moved. Inside a function the symbol vouches for it, except for a block
 * (`span`), whose message does not say which block it is. Otherwise only the
 * changed text does.
 */
export function sameIdentity(left, right) {
  if (!mayMatch(left, right)) return false;
  if (left.finding.symbol && !left.finding.span) return true;
  return left.text !== "" && left.text === right.text;
}

export function groupBy(items, keyOf) {
  const groups = new Map();
  for (const item of items) {
    const key = keyOf(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  for (const group of groups.values()) group.sort((a, b) => a.line - b.line);
  return groups;
}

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

/**
 * Whether two placed findings (`{ finding, hunk, text }`) are one finding
 * that moved. A file-level finding never moves. Inside a function the symbol
 * vouches for it; outside one only the text of the changed line does.
 */
export function sameIdentity(left, right) {
  if (findingKey(left.finding) !== findingKey(right.finding)) return false;
  if (FILE_LEVEL_RULES.has(left.finding.rule)) return false;
  if (left.finding.symbol) return true;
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

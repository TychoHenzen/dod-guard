// Compares the issue's `## Acceptance criteria` checklist with the one in the pull request body, for the
// ordinary path. Every function here is pure: the caller reads GitHub and passes the issue and the pull
// request in.
import { acceptanceCriteria, acceptanceItems } from "../../../../lib/acceptance-criteria.mjs";

const BULLET = /^(?:[-*+]|\d+[.)])\s+/;

function normalized(text) {
  return String(text).replace(/\s+/g, " ").trim();
}

function nestedText(line) {
  return line.trim().replace(BULLET, "");
}

// The lines of a pull request item that sit under a criterion. acceptanceCriteria joins a wrapped line
// and a nested bullet into the item's text, so the item holds the criterion exactly when its first lines
// read as the criterion, however they wrap. What follows those lines is the nested part. A criterion that
// the pull request rewords on its own line matches no run of first lines, so it has no nested part.
function nestedLines(raw, wanted) {
  const lines = raw.split("\n");
  for (let taken = 1; taken < lines.length; taken += 1) {
    if (normalized(lines.slice(0, taken).join(" ")) === wanted) {
      return lines.slice(taken).map(nestedText);
    }
  }
  return [];
}

// Whether an item sits anywhere below another one in the checklist.
function isUnder(items, item, ancestor) {
  for (let at = item.parent; at !== null; at = items[at].parent) {
    if (at === ancestor.at) {
      return true;
    }
  }
  return false;
}

// A checkbox nested under a criterion that the issue does not list as a criterion of its own. It is a
// nested line of that criterion, not an item of its own, so it can neither pass as checked nor count as an
// extra unchecked item.
function strayChildren(items, item, wanted) {
  return items.filter((child) => isUnder(items, child, item) && !wanted.includes(child.key));
}

// The pull request item that stands for one criterion, with the lines nested under it. An item with the
// same text counts first. Otherwise the item whose first lines read as the criterion counts, and its
// extra lines are the nested ones. A nested checkbox the issue does not list adds its text to those lines.
function findItem(items, wanted) {
  const exact = items.findLast((item) => item.key === wanted);
  if (exact) {
    return { item: exact, nested: [] };
  }
  return items.map((item) => ({ item, nested: nestedLines(item.text, wanted) })).find((hit) => hit.nested.length > 0);
}

function matchCriterion(items, wanted, allWanted) {
  const found = findItem(items, wanted);
  if (!found) {
    return null;
  }
  const stray = strayChildren(items, found.item, allWanted);
  return {
    item: found.item,
    nested: [...found.nested, ...stray.map((child) => child.key)],
    claimed: [found.item, ...stray],
  };
}

const ONE_LINE = { subject: "a nested line", verb: "makes", object: "that line" };
const MANY_LINES = { subject: "nested lines", verb: "make", object: "those lines" };

// Names the criterion and every nested line, says they make the criterion's text differ from the issue's,
// and says what to do, so nobody has to hunt for a criterion that is there.
function wordsFor(nested) {
  if (nested.length === 1) {
    return ONE_LINE;
  }
  return MANY_LINES;
}

function nestedReason(text, nested) {
  const words = wordsFor(nested);
  const quoted = nested.map((line) => `"${line}"`).join(", ");
  const cause = `has ${words.subject} ${quoted} under it in the pull request body, which ${words.verb} its text differ`;
  return `acceptance criterion "${text}" ${cause} from the issue's; move ${words.object} out of the checklist`;
}

function criterionGaps(match, text) {
  if (match === null) {
    return [`acceptance criterion missing from the pull request body: ${text}`];
  }
  const gaps = [];
  if (!match.item.checked) {
    gaps.push(`acceptance criterion unchecked in the pull request body: ${text}`);
  }
  if (match.nested.length > 0) {
    gaps.push(nestedReason(text, match.nested));
  }
  return gaps;
}

// An extra item the pull request adds may stay only when it is checked. An item that stands for a
// criterion is judged with that criterion, so it never counts again as an extra.
function extraGaps(items, wanted, matches) {
  const claimed = new Set(matches.flatMap((match) => match?.claimed ?? []));
  return items
    .filter((item) => !(item.checked || wanted.includes(item.key) || claimed.has(item)))
    .map((item) => `unchecked item in the pull request body: ${item.key}`);
}

// The issue's checklist is the source of truth. The pull request body must list each of its criteria under
// the same heading, with the same text once whitespace is collapsed, and checked. A line nested under a
// criterion makes its text differ, so it is refused by name, never reported as a missing criterion.
function acceptanceGaps(live) {
  const wanted = acceptanceCriteria(live.issue?.body).map((item) => normalized(item.text));
  if (wanted.length === 0) {
    return [`issue #${live.issueNumber} has no ## Acceptance criteria checklist`];
  }
  const items = acceptanceItems(live.pull?.body).map((item, at) => ({ ...item, at, key: normalized(item.text) }));
  const matches = wanted.map((text) => matchCriterion(items, text, wanted));
  const gaps = wanted.flatMap((text, at) => criterionGaps(matches[at], text));
  return [...gaps, ...extraGaps(items, wanted, matches)];
}

export { acceptanceGaps };

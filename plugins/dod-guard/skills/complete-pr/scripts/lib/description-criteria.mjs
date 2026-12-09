// Sets the ## Acceptance criteria boxes of a pull request description from the handoff matrix, and
// adds each criterion of the issue's checklist that the description lacks, in the issue's words.
// An item that stands for no issue criterion keeps its box. Pure.
import { acceptanceCriteria, markedLines } from "../../../../lib/acceptance-criteria.mjs";
import { criterionLabel } from "../../../../lib/record-id-remainders.mjs";
import { sectionBounds } from "./description-sections.mjs";

const CRITERIA_HEADING = "## Acceptance criteria";
const CHECKBOX = /^(\s*- \[)[ xX](\].*)$/;
const WRAPPED = /^[ \t]+\S/;

function normalized(text) {
  return String(text).replace(/\s+/g, " ").trim();
}

const isOwn = (row, label) => row.contract === label || row.id === label;
const holdsAt = (row, headSha) => ["pass", "inapplicable"].includes(row.status) && row.headSha === headSha;

// A criterion is proven when a row passes it and every row of it passes, or is ruled out, at the head.
function mark(criterion, { rows, headSha }) {
  const own = rows.filter((row) => isOwn(row, criterion.label));
  const proven = own.some((row) => row.status === "pass") && own.every((row) => holdsAt(row, headSha));
  if (proven) {
    return "x";
  }
  return " ";
}

// The issue criterion a description item stands for: the one in the same words, else the one that
// opens with the same id.
function criterionFor(criteria, text) {
  const same = criteria.find((criterion) => normalized(criterion.text) === normalized(text));
  return same ?? criteria.find((criterion) => criterion.label === criterionLabel(text));
}

function checkboxLines(marked, bounds) {
  const found = [];
  for (let at = bounds.start + 1; at < bounds.end; at += 1) {
    if (!marked[at].fenced && CHECKBOX.test(marked[at].text)) {
      found.push(at);
    }
  }
  return found;
}

// Where a missing criterion goes: after the last item and its wrapped lines.
function appendPoint(marked, bounds, boxes) {
  let at = (boxes.at(-1) ?? bounds.start) + 1;
  while (at < bounds.end && WRAPPED.test(marked[at].text)) {
    at += 1;
  }
  return at;
}

function newItems(criteria, facts) {
  return criteria.map((criterion) => `- [${mark(criterion, facts)}] ${criterion.text}`);
}

// facts: { criteria, rows, headSha }. The description's items and its checkbox lines are in one order.
function markCriteria(body, facts) {
  const marked = markedLines(body);
  const bounds = sectionBounds(marked, CRITERIA_HEADING);
  if (bounds === null) {
    return `${body.trimEnd()}\n\n${CRITERIA_HEADING}\n${newItems(facts.criteria, facts).join("\n")}\n`;
  }
  const out = marked.map((line) => line.text);
  const boxes = checkboxLines(marked, bounds);
  const items = acceptanceCriteria(body);
  const shown = new Set();
  for (const [index, at] of boxes.entries()) {
    const criterion = criterionFor(facts.criteria, items[index].text);
    if (criterion) {
      shown.add(criterion);
      out[at] = out[at].replace(CHECKBOX, `$1${mark(criterion, facts)}$2`);
    }
  }
  const missing = facts.criteria.filter((criterion) => !shown.has(criterion));
  out.splice(appendPoint(marked, bounds, boxes), 0, ...newItems(missing, facts));
  return out.join("\n");
}

export { markCriteria };

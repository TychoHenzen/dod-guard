// Cross-checks the ids an issue body states against the records that must
// agree with them: acceptance-evidence ids against the `## Acceptance criteria`
// checkboxes, and requirement ids against the criteria that cite them. Every
// function is pure and returns remainder lines for the caller to report.
import { acceptanceCriteria, markedLines } from "./acceptance-criteria.mjs";

// A checkbox opens with its criterion id, such as "AC-1" in "- [ ] AC-1 ...".
function criterionLabel(text) {
  return /^[*_`]*([^\s*_`:]+)/.exec(text)?.[1];
}

function checkboxIds(body) {
  return acceptanceCriteria(body)
    .map((criterion) => criterionLabel(criterion.text))
    .filter(Boolean);
}

function acceptanceIdRemainder(body, acceptance) {
  const boxIds = checkboxIds(body);
  if (boxIds.length === 0) return ["Acceptance criteria section has no checkbox"];
  const evidenceIds = acceptance.map((entry) => (typeof entry?.id === "string" ? entry.id.trim() : "")).filter(Boolean);
  return [
    ...boxIds
      .filter((id) => !evidenceIds.includes(id))
      .map((id) => `${id} acceptance criterion has no acceptance-evidence entry`),
    ...evidenceIds
      .filter((id) => !boxIds.includes(id))
      .map((id) => `acceptance-evidence entry ${id} has no Acceptance criteria checkbox`),
  ];
}

// A requirement bullet opens with its id, as in "- R-1 ..." or "* R-1 ...", at any indent.
const REQUIREMENT_BULLET = /^\s*[-*] +[*_`]*(R-\d+)(?!\d)/;
const CONTINUATION = /^[ \t]+\S/;

// The requirements of the record, in order, as { id, text }. An indented line
// that opens no requirement of its own (a wrapped line) joins the open
// requirement's text with a newline, up to the next requirement bullet or the
// next unindented non-blank line. Fenced lines are never part of a requirement.
// A repeated id stays in the list so that requirementIdRemainder can report it.
function requirementEntries(requirements) {
  const entries = [];
  let open = null;
  for (const line of markedLines(requirements ?? "").filter((marked) => !marked.fenced)) {
    const id = REQUIREMENT_BULLET.exec(line.text)?.[1];
    if (id !== undefined) {
      open = { id, lines: [line.text.trim()] };
      entries.push(open);
    } else if (open !== null && CONTINUATION.test(line.text)) {
      open.lines.push(line.text.trim());
    } else if (line.text.trim() !== "") {
      open = null;
    }
  }
  return entries.map(({ id, lines }) => ({ id, text: lines.join("\n") }));
}

function requirementIds(requirements) {
  return requirementEntries(requirements).map((entry) => entry.id);
}

// Whole-token match: "R-1" never matches inside "R-10" or "XR-1".
function citedRequirementIds(text) {
  return [...text.matchAll(/(?<![\w-])R-\d+(?!\d)/g)].map((match) => match[0]);
}

function requirementIdRemainder(body, requirements) {
  const ids = requirementIds(requirements);
  if (ids.length === 0) return ["requirements record has no R-n requirement"];
  const distinct = [...new Set(ids)];
  const criteria = acceptanceCriteria(body);
  const citedPerCriterion = criteria.map((criterion) => [...new Set(citedRequirementIds(criterion.text))]);
  const cited = new Set(citedPerCriterion.flat());
  return [
    ...distinct
      .filter((id) => ids.filter((other) => other === id).length > 1)
      .map((id) => `${id} requirement id is repeated`),
    ...distinct.filter((id) => !cited.has(id)).map((id) => `${id} requirement is cited by no acceptance criterion`),
    ...criteria.flatMap((criterion, index) =>
      citedPerCriterion[index]
        .filter((id) => !ids.includes(id))
        .map((id) => `${criterionLabel(criterion.text)} cites ${id} which is not a requirement`),
    ),
  ];
}

export { acceptanceIdRemainder, criterionLabel, requirementEntries, requirementIdRemainder };

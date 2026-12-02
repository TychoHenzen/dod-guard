// Checks a refined issue body against standards/pbi-format.md: every
// requirement states SHALL or MUST, and every acceptance checkbox is one named
// WHEN/THEN scenario. The refinement proof applies it only when
// refine-backlog-item passes --pbi-format, so a body refined before the
// standard keeps passing next-ticket. Every function is pure.
import { acceptanceCriteria } from "./acceptance-criteria.mjs";
import { criterionLabel, requirementEntries } from "./record-id-remainders.mjs";

// Whole uppercase words, so "SHALL NOT" and "MUST NOT" count and "shall" does not.
const NORMATIVE = /\b(?:SHALL|MUST)\b/;
// "AC-1 (R-1, R-2) Name: WHEN <condition> THEN <outcome>", the citation group
// optional. The name cannot open with "(", so a citation group is never the name.
const SCENARIO = /^\S+\s+(?:\([^)]*\)\s+)?(?!\()[^:\n]*\w[^:\n]*:\s+WHEN\s[\s\S]*\sTHEN\s+\S/;
const NOT_A_SCENARIO = "acceptance criterion is not written as Name: WHEN <condition> THEN <outcome>";

function requirementWordingRemainder(requirements) {
  return requirementEntries(requirements)
    .filter((entry) => !NORMATIVE.test(entry.text))
    .map((entry) => `${entry.id} requirement states no SHALL or MUST`);
}

function scenarioRemainder(body) {
  return acceptanceCriteria(body)
    .filter((criterion) => !SCENARIO.test(criterion.text))
    .map((criterion) => `${criterionLabel(criterion.text)} ${NOT_A_SCENARIO}`);
}

function pbiFormatRemainder(body, requirements) {
  return [...requirementWordingRemainder(requirements), ...scenarioRemainder(body)];
}

export { pbiFormatRemainder };

// Checks a PBI body against standards/pbi-format.md. It runs only under
// --pbi-format. Every function is pure and returns remainder lines for the
// caller to report.
import { acceptanceCriteria } from "./acceptance-criteria.mjs";
import { criterionLabel, requirementEntries } from "./record-id-remainders.mjs";

const NORMATIVE = /\b(?:SHALL|MUST)\b/;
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
    .map((criterion) => {
      // ASSUMPTION: the plan names no label for a checkbox with no id; "(no id)" keeps it reported.
      const label = criterionLabel(criterion.text) ?? "(no id)";
      return `${label} ${NOT_A_SCENARIO}`;
    });
}

function pbiFormatRemainder(body, requirements) {
  return [...requirementWordingRemainder(requirements), ...scenarioRemainder(body)];
}

export { pbiFormatRemainder };

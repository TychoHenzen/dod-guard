// The sections that later stages append to a handoff comment and that a rebuild copies unchanged to
// the end of the new one: the preflight checkpoint, then the conflict triage record. The builder cannot
// make either again, so a section it cannot copy whole is a problem and is never dropped or cut.

import { HANDOFF_LIMITS, lineProblem } from "../../../lib/handoff-limits.mjs";
import { handoffSection } from "../../../lib/handoff-section.mjs";
import { checkpointSection } from "../../../lib/preflight-checkpoint.mjs";
import { triageLineProblems } from "../../../lib/triage-limits.mjs";

const TRIAGE_HEADING = "## Conflict triage";

function checkpointProblems({ error, section }) {
  if (error) {
    return [error];
  }
  if (!section) {
    return [];
  }
  return [lineProblem("the carried ## Preflight checkpoint", section, HANDOFF_LIMITS.checkpoint)].filter(Boolean);
}

// A comment holds one record at most, because two of the largest size do not fit its cap. Copying one
// of two would drop the other without a word, so both are refused. The record has no limit as a whole.
function triageProblems({ count, section }) {
  if (count > 1) {
    return [
      `the previous handoff holds ${count} ${TRIAGE_HEADING} sections where only one is allowed; ` +
        "keep only the latest conflict merge's record",
    ];
  }
  if (section === null) {
    return [];
  }
  return triageLineProblems(`the carried ${TRIAGE_HEADING} line`, section.split("\n"));
}

// Returns { problems, text }, where text is each carried section after a blank line, or "" for none.
function carriedSections(previousHandoff) {
  const checkpoint = checkpointSection(previousHandoff);
  const triage = handoffSection(previousHandoff, TRIAGE_HEADING);
  return {
    problems: [...checkpointProblems(checkpoint), ...triageProblems(triage)],
    text: [checkpoint.section, triage.section]
      .filter(Boolean)
      .map((section) => `\n${section}`)
      .join(""),
  };
}

export { carriedSections };

import { clip, shownPath } from "./finding-text.mjs";
import { RULE_SHOWN } from "./scanner-summary.mjs";

// The review body's collapsed "Unchanged at base (info)" section: the merge
// base's findings, counted per file and rule.

// ASSUMPTION: a reader rarely opens findings the merge base already had, so at
// most INFO_LISTED lines show and the rest are counted. At 8 the body bound
// stays near 7450 of the 8000-character cap.
const INFO_LISTED = 8;
const INFO_NOTE = "The merge base already had these findings. They are not counted above and need no reply.";

function infoLine({ file, rule, count }) {
  return `- \`${shownPath(file)}\` \`${clip(rule, RULE_SHOWN)}\` x${count}`;
}

function infoOverflow(left) {
  return left > 0 ? [`...and ${left} more, not listed.`] : [];
}

// Lines of the info section: nothing when no finding was unchanged at base, else
// a collapsed section that lists at most INFO_LISTED of them and counts the rest.
function infoSection(unchanged) {
  if (unchanged.length === 0) {
    return [];
  }
  return [
    "",
    "<details>",
    // biome-ignore lint/security/noSecrets: a fixed HTML label in the review body, not a credential
    "<summary>Unchanged at base (info)</summary>",
    "",
    INFO_NOTE,
    "",
    ...unchanged.slice(0, INFO_LISTED).map(infoLine),
    ...infoOverflow(unchanged.length - INFO_LISTED),
    "",
    "</details>",
  ];
}

export { INFO_LISTED, infoOverflow, infoSection };

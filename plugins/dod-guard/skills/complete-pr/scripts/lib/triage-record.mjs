// Renders the "## Conflict triage" record the command posts for a run. It reads
// only the values the run already holds and runs no git. The record is short by
// design: the judge states each basis once and every decision cites it by id,
// each conflicted path is one line, and lib/triage-limits.mjs bounds every
// count and line. A record over a limit is refused with the problems, never cut.
import { TRIAGE_LIMITS, triageLineProblems } from "../../../../lib/triage-limits.mjs";
import { isGenerated } from "./triage-record-generated.mjs";
import { recordLines } from "./triage-record-lines.mjs";

// The generated paths share one line of the record, so only the judged ones count.
function countProblems({ conflicts, bases, answers, verification }) {
  const judged = conflicts.filter((conflict) => !isGenerated(conflict));
  return [
    ["judged conflicted paths", judged, TRIAGE_LIMITS.conflicts],
    ["bases", bases, TRIAGE_LIMITS.bases],
    ["investigator answers", answers, TRIAGE_LIMITS.answers],
    ["verification results", verification, TRIAGE_LIMITS.verification],
  ]
    .filter(([, items, limit]) => items.length > limit)
    .map(
      ([label, items, limit]) =>
        `the record has ${items.length} ${label}, over the ${limit} it holds; keep only what the decisions rest on`,
    );
}

// Returns { text } with the record, else { ok: false, problems } naming each
// count and line over its limit, so the caller writes those parts shorter.
export function buildTriageRecord({
  trustedHead,
  recordedBase,
  mergeSha = null,
  conflicts = [],
  bases = [],
  decisions = [],
  answers = [],
  verification = [],
  stop = null,
}) {
  const input = { trustedHead, recordedBase, mergeSha, conflicts, bases, decisions, answers, verification, stop };
  const lines = recordLines(input);
  const problems = [...countProblems(input), ...triageLineProblems("the record line", lines)];
  if (problems.length > 0) {
    return { ok: false, problems };
  }
  return { text: `${lines.join("\n")}\n` };
}

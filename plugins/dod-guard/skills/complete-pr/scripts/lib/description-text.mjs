// Rewrites a structured pull request description so it agrees with the head being merged, by the
// rules of "Create or update the draft" in skills/submit-draft-pr/SKILL.md. A criterion is checked
// only where the handoff matrix passes it at that head, the ## Convergence block names that head, and
// a check recorded for an older head stops naming it. Every function is pure; description-sync.mjs
// reads and writes GitHub.
import { acceptanceCriteria, markedLines } from "../../../../lib/acceptance-criteria.mjs";
import { criterionLabel } from "../../../../lib/record-id-remainders.mjs";
import { bindConvergence, staleHeads } from "./description-convergence.mjs";
import { markCriteria } from "./description-criteria.mjs";

const EARLIER = "an earlier commit";
// ASSUMPTION: a hex run of 7 or more characters that follows no "/" is a commit name; one inside a
// URL stays, so a link to the older commit still opens it.
const COMMIT_NAME = /(?<![\w/])(?:(?:head|commit) )?(`?)([0-9a-f]{7,40})\1(?!\w)/gi;

function namesOneOf(name, heads) {
  const lower = name.toLowerCase();
  return heads.some((head) => head.startsWith(lower) || lower.startsWith(head));
}

// A check that ran on an older commit stays on record but no longer names it. Renaming it to the
// merged head would claim a run that never happened there. A fenced line is quoted output and stays.
function retireOlderHeads(body, heads) {
  const swap = (found, _quote, name) => {
    if (namesOneOf(name, heads)) {
      return EARLIER;
    }
    return found;
  };
  const retire = ({ fenced, text }) => {
    if (fenced) {
      return text;
    }
    return text.replace(COMMIT_NAME, swap);
  };
  return markedLines(body).map(retire).join("\n");
}

function rewrite(body, facts, checks) {
  const ticked = markCriteria(body, facts);
  const bound = bindConvergence(ticked, { ...facts, checks });
  return retireOlderHeads(bound, staleHeads(body, facts.headSha));
}

function checksLine(headSha, checks) {
  const named = (bucket) => checks.filter((check) => check.bucket === bucket).map((check) => check.name);
  const parts = [
    ["passed", named("pass")],
    ["skipped", named("skipping")],
  ]
    .filter(([, names]) => names.length > 0)
    .map(([verb, names]) => `required checks ${verb} (${names.join(", ")})`);
  return `- Checks at ${headSha}: ${parts.join("; ")}`;
}

// Returns the description to write, or null when the current one already agrees with the evidence.
// facts: { criteria, rows, headSha, issueNumber, checks }. A description that needs a change also
// gets one line naming the merged head and the checks that passed on it.
function correctedDescription(current, facts) {
  const body = current.replace(/\r\n/g, "\n");
  if (rewrite(body, facts).trimEnd() === body.trimEnd()) {
    return null;
  }
  return rewrite(body, facts, checksLine(facts.headSha, facts.checks));
}

// The issue's own checklist, each criterion with the id it opens with.
function issueCriteria(issueBody) {
  return acceptanceCriteria(issueBody).map(({ text }) => ({ text, label: criterionLabel(text) }));
}

export { correctedDescription, issueCriteria };

// Flags a planned acceptance row that only a pull request's own CI can pass.
// next-ticket proves every row before a pull request exists, so such a check is pending exact-head CI under
// Verification, outside the matrix.
// Pure. Only the refinement proof applies it, because post-push never judges how a body is written.
// biome-ignore-all lint/security/noSecrets: the flagged strings are regular expression sources, not secrets

import { normalizeRow } from "./matrix-row-normalize.mjs";

const PR = "(?:pull request|PR)";
const PR_CHECK = `\\b${PR}(?:'s|s')?\\s+(?:own\\s+)?(?:CI|checks?|status checks?|workflow runs?)\\b`;
// ASSUMPTION: after "of", "on" or "for", a bare "check" can mean a local check of the pull request body, and
// "ci.yml runs on" describes the workflow file, so neither is read as a run of the pull request.
const CHECK_OF_PR =
  "\\b(?:CI(?:\\s+runs?)?|(?:ci\\.yml|workflow)\\s+run|status\\s+checks?)\\s+(?:of|on|for)\\s+" +
  `(?:(?:the|a|this)\\s+)?(?:draft\\s+)?${PR}\\b`;
const EXACT_HEAD_CHECK = "\\b(?:exact|pushed)[- ]head\\s+(?:CI|checks?|runs?)\\b";
const HEAD_RUN =
  "\\b(?:CI|ci\\.yml)\\s+runs?\\b[^.\\n]{0,40}?\\b(?:on|for|at)\\s+(?:the\\s+)?" +
  "(?:pushed\\s+|branch\\s+|exact\\s+)?head\\b";
const DISPATCH = "\\bfull=true\\b|\\bworkflow_dispatch\\b|\\bgh\\s+workflow\\s+run\\b";
const REQUIRED_CHECKS = "\\brequired\\s+(?:status\\s+)?checks?\\b";
const RUN_NOUN = "\\b(?:ci\\.yml|CI|status\\s+checks?|workflow\\s+runs?)\\b";

// A negated noun ("no pull request CI") restates the rule. It is cut from the text before any ask is read, so no
// other ask can be built on it ("CI run for the head"), while a later clause is still read.
const NEGATED_NOUNS = [PR_CHECK, EXACT_HEAD_CHECK, DISPATCH, REQUIRED_CHECKS, RUN_NOUN].join("|");
const NEGATED = new RegExp(`\\b(?:no|not|never|without)\\s+(?:an?\\s+|the\\s+)?(?:${NEGATED_NOUNS})`, "gi");

// ASSUMPTION: these phrasings are the ones seen on CardCleaner #492 and #445, in either word order. A row worded
// another way passes this rule and is refused by post-push as before.
const ASKS = [
  ["a pull request's CI run", `${PR_CHECK}|${CHECK_OF_PR}`],
  ["an exact-head CI run", EXACT_HEAD_CHECK],
  ["a CI run on the head", HEAD_RUN],
  ["a workflow dispatch", DISPATCH],
  ["the required checks", REQUIRED_CHECKS],
].map(([label, source]) => ({ label, pattern: new RegExp(source, "i") }));

const WHY = "which no run can supply before the draft pull request exists";
const FIX = 'move it out of the matrix to a "Pending exact-head CI" line under Verification';

function rowText(row) {
  return [row.proof, row.expected, row.evidence].filter((part) => part !== null).join("\n");
}

function asksIn(text) {
  // A mark no pattern reads as a space, so the words around a cut never join into a new ask.
  const asked = text.replace(NEGATED, "|");
  return ASKS.filter(({ pattern }) => pattern.test(asked)).map(({ label }) => label);
}

function rowRemainder(raw, index) {
  if (!raw || typeof raw !== "object") {
    return [];
  }
  const row = normalizeRow(raw, index);
  if (row.status === "inapplicable") {
    return [];
  }
  const asks = asksIn(rowText(row));
  if (asks.length === 0) {
    return [];
  }
  const label = row.id ?? `#${index + 1}`;
  return [`planned acceptance row ${label} needs ${asks.join(" and ")}, ${WHY}; ${FIX}`];
}

function pullRequestCiRowRemainder(rows) {
  if (!Array.isArray(rows)) {
    return [];
  }
  return rows.flatMap(rowRemainder);
}

export { pullRequestCiRowRemainder };

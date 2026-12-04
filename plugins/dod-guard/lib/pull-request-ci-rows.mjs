// Flags a planned acceptance row that only a pull request's own CI can pass: its proof, expected, or evidence text asks
// for a run or check that appears only once a pull request is open. next-ticket proves every row before a pull request
// exists, so such a check is pending exact-head CI under Verification. Pure. Only the refinement proof applies this
// rule, because post-push never judges how a body is written.
import { normalizeRow } from "./matrix-row-normalize.mjs";

// biome-ignore-start lint/security/noSecrets: regular expression sources, not credentials.
// A negated phrase ("no pull request CI run") restates the rule, so it is not a request.
const NOT_NEGATED = "(?<!\\b(?:no|not|never|without)\\s+(?:an?\\s+|the\\s+)?)";

// ASSUMPTION: these phrasings are the ones seen on CardCleaner #492 and #445. A row worded another way passes this
// rule and is refused by post-push as before.
const ASKS = [
  [
    "a pull request's CI run",
    "\\b(?:pull request|PR)(?:'s|s')?\\s+(?:own\\s+)?(?:CI|checks?|status checks?|workflow runs?)\\b",
  ],
  ["an exact-head CI run", "\\b(?:exact|pushed)[- ]head\\s+(?:CI|checks?|runs?)\\b"],
  [
    "a CI run on the head",
    "\\b(?:CI|ci\\.yml)\\s+runs?\\b[^.\\n]{0,40}?\\b(?:on|for|at)\\s+(?:the\\s+)?" +
      "(?:pushed\\s+|branch\\s+|exact\\s+)?head\\b",
  ],
  ["a workflow dispatch", "\\bfull=true\\b|\\bworkflow_dispatch\\b|\\bgh\\s+workflow\\s+run\\b"],
  ["the required checks", "\\brequired\\s+(?:status\\s+)?checks?\\b"],
].map(([label, source]) => ({ label, pattern: new RegExp(`${NOT_NEGATED}(?:${source})`, "i") }));
// biome-ignore-end lint/security/noSecrets: regular expression sources, not credentials.

const WHY = "which no run can supply before the draft pull request exists";
const FIX = 'move it out of the matrix to a "Pending exact-head CI" line under Verification';

function rowText(row) {
  return [row.proof, row.expected, row.evidence].filter((part) => part !== null).join("\n");
}

function asksIn(text) {
  return ASKS.filter(({ pattern }) => pattern.test(text)).map(({ label }) => label);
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

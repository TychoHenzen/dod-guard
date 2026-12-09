// A structured pull request for the description tests: the two heads, the issue's checklist, the
// description as submit-draft-pr writes it, and the handoff matrix rows.

// biome-ignore lint/security/noSecrets: A commit name made up for a test, not a credential.
const DRAFT_HEAD = "206e906b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f";
// biome-ignore lint/security/noSecrets: A commit name made up for a test, not a credential.
const MERGED_HEAD = "460c721a9b8c7d6e5f4a3b2c1d0e9f8a7b6c5d4e";
// biome-ignore lint/security/noSecrets: A commit name made up for a test, not a credential.
const BASE_SHA = "52356702ba5c6c84c8312141feb788550737476d";
const SHORT_LENGTH = 7;
const PULL_NUMBER = 24;
const ISSUE_NUMBER = 44;
const CI_CRITERION = 4;
const HANDOFF_URL = `https://github.com/owner/repo/issues/${ISSUE_NUMBER}#issuecomment-7510377401`;
const CRITERIA = [
  "AC-1 (R-1) Build: WHEN the job runs THEN it builds",
  "AC-2 (R-2) Lint: WHEN the job runs THEN it lints",
  "AC-3 (R-3) Test: WHEN the job runs THEN it tests",
  "AC-4 (R-4) CI: WHEN both new CI steps run THEN CI passes",
];

function box(open, number) {
  if (open.includes(number)) {
    return " ";
  }
  return "x";
}

// The checklist with every box checked except the numbered criteria in open.
function checklist(open = []) {
  return CRITERIA.map((text, at) => `- [${box(open, at + 1)}] ${text}`).join("\n");
}

const ALL_OPEN = CRITERIA.map((_, at) => at + 1);

const ISSUE_BODY = `## Outcome\nTwo CI steps.\n\n## Acceptance criteria\n${checklist(ALL_OPEN)}\n`;

function convergence(head) {
  return [
    "## Convergence",
    `- Handoff: ${HANDOFF_URL} (head ${head})`,
    `- Preflight checkpoint: same handoff record (head ${head})`,
    "- Remainder: none",
  ].join("\n");
}

// A description written at one head, with the older commit named in the places a draft names it.
function draftBody(head, { open = [CI_CRITERION] } = {}) {
  const short = head.slice(0, SHORT_LENGTH);
  return [
    "## Changes",
    "- Two CI steps.",
    "",
    `## Verification (head ${short})`,
    `Checks at ${short}`,
    `- \`npm test\` passed at \`${head}\`.`,
    `- Pending exact-head CI: build-test, run 48041323511 passed at ${head}.`,
    `- Control on the base ${BASE_SHA}: the new test fails.`,
    "",
    "## Acceptance criteria",
    checklist(open),
    "",
    convergence(head),
    "",
    `Closes #${ISSUE_NUMBER}`,
    "",
  ].join("\n");
}

// One passing row per criterion, with the rows of the named criteria changed.
function matrixRows(overrides = {}) {
  return CRITERIA.map((_, at) => {
    const contract = `AC-${at + 1}`;
    return { id: `M${at + 1}`, contract, status: "pass", observed: "passed", ...overrides[contract] };
  });
}

export {
  BASE_SHA,
  CI_CRITERION,
  CRITERIA,
  checklist,
  convergence,
  DRAFT_HEAD,
  draftBody,
  HANDOFF_URL,
  ISSUE_BODY,
  ISSUE_NUMBER,
  MERGED_HEAD,
  matrixRows,
  PULL_NUMBER,
  SHORT_LENGTH,
};

// The line rules of the description correction: the Convergence block, the criteria list, and which
// commit names change.
// biome-ignore-all lint/correctness/noNodejsModules: node:test and node:assert are the test harness
import assert from "node:assert/strict";
import { test } from "node:test";
import { correctedDescription, issueCriteria } from "./description-text.mjs";
import {
  CRITERIA,
  checklist,
  DRAFT_HEAD,
  HANDOFF_URL,
  ISSUE_BODY,
  ISSUE_NUMBER,
  MERGED_HEAD,
  matrixRows,
  SHORT_LENGTH,
} from "./harness/described-pull.mjs";

const SHORT = DRAFT_HEAD.slice(0, SHORT_LENGTH);
const FIRST_THREE = 3;
const COMMIT_URL = `https://github.com/owner/repo/commit/${DRAFT_HEAD}`;
// The one trailing character that String.trimEnd strips and the proof's space-or-tab rule does not.
const NBSP_CODE_POINT = 0xa0;
const NBSP = String.fromCodePoint(NBSP_CODE_POINT);

function correct(body) {
  return correctedDescription(body, {
    checks: [
      { bucket: "pass", name: "build-test" },
      { bucket: "skipping", name: "quality-guard" },
    ],
    criteria: issueCriteria(ISSUE_BODY),
    headSha: MERGED_HEAD,
    issueNumber: ISSUE_NUMBER,
    rows: matrixRows().map((row) => ({ ...row, headSha: MERGED_HEAD })),
  });
}

test("a conflict draft's block gets the checkpoint line and no remainder", () => {
  const body = [
    "## Acceptance criteria",
    checklist(),
    "",
    "## Convergence",
    `- Handoff: ${HANDOFF_URL} (head ${DRAFT_HEAD})`,
    "- Preflight checkpoint: none yet",
    "- Remainder: merge conflict with master, triage pending",
    "- static-analysis failed",
    "",
    `Closes #${ISSUE_NUMBER}`,
  ].join("\n");

  const block = [
    "## Convergence",
    `- Handoff: ${HANDOFF_URL} (head ${MERGED_HEAD})`,
    `- Preflight checkpoint: same handoff record (head ${MERGED_HEAD})`,
    `- Checks at ${MERGED_HEAD}: required checks passed (build-test); required checks skipped (quality-guard)`,
    "- Remainder: none",
    "",
    `Closes #${ISSUE_NUMBER}`,
  ].join("\n");
  assert.ok(correct(body).endsWith(block), correct(body));
});

test("a missing criterion is added in the issue's words after the listed ones", () => {
  const listed = checklist().split("\n").slice(0, FIRST_THREE).join("\n");

  const corrected = correct(`## Acceptance criteria\n${listed}\n\nA note.\n`);

  assert.ok(corrected.includes(`${listed}\n- [x] ${CRITERIA[3]}\n\nA note.`), corrected);
});

test("a description with neither section gets both", () => {
  const corrected = correct(`Closes #${ISSUE_NUMBER}\n`);

  assert.ok(corrected.includes(`## Acceptance criteria\n${checklist()}\n`), corrected);
  assert.ok(corrected.includes(`- Handoff: the implementation handoff comment on #${ISSUE_NUMBER}`), corrected);
});

// The merge reads a description's sections as the proof does, so a heading that the proof's reader
// does not take is not a section here either: the correction adds a real one and never throws.
test("a heading ending in a non-breaking space is not a section", () => {
  const body = [
    `## Acceptance criteria${NBSP}`,
    checklist(),
    "",
    `## Convergence${NBSP}`,
    `- Handoff: ${HANDOFF_URL} (head ${DRAFT_HEAD})`,
  ].join("\n");

  const corrected = correct(body);

  assert.ok(corrected.includes(`\n## Acceptance criteria\n${checklist()}\n`), corrected);
  const handoff = `- Handoff: the implementation handoff comment on #${ISSUE_NUMBER} (head ${MERGED_HEAD})`;
  assert.ok(corrected.includes(`\n## Convergence\n${handoff}`), corrected);
});

test("an older head stays inside links and quoted output only", () => {
  const body = [
    `- See [the fix](${COMMIT_URL}) from commit ${SHORT}.`,
    "```",
    `HEAD is now at ${SHORT}`,
    "```",
    "## Convergence",
    `- Handoff: ${HANDOFF_URL} (head ${SHORT})`,
    "- Remainder: none",
  ].join("\n");

  const corrected = correct(body);

  assert.ok(corrected.includes(`- See [the fix](${COMMIT_URL}) from an earlier commit.`), corrected);
  assert.ok(corrected.includes(`HEAD is now at ${SHORT}`), corrected);
});

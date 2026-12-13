// Holds quick-pbi's required-check fix path to the rows it must rebuild before Update mode, and to the neighbours
// it must leave alone: conflict triage's own rebind, fix-pr-review's rebind steps, the ordinary path, next-ticket's
// stale-handoff resume, and the stops that stay final. Skills are prose, so each test pins one fact in them.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const SECTION_BREAK = /\r?\n## /u;
const STAGE_SIX = /\r?\n6\. /u;
const WHITESPACE = /\s+/gu;

function readText(relativePath) {
  return readFileSync(new URL(relativePath, import.meta.url), "utf8");
}

// One section of a document with its whitespace collapsed, or "" when no section has the heading.
function sectionOf(markdown, heading) {
  const section = markdown.split(SECTION_BREAK).find((part) => part.split("\n")[0].trim() === heading);
  return (section ?? "").replace(WHITESPACE, " ");
}

function missing(text, fragments) {
  return fragments.filter((fragment) => !text.includes(fragment));
}

const REBIND_STEP_ONE = [
  "rebuild the implementation handoff at the new head",
  'by step 1 of "Rebind the handoff" in `skills/fix-pr-review/SKILL.md`,',
  "observing every acceptance row again there",
].join(" ");

const quickPbi = readText("../SKILL.md");
const stageSix = (quickPbi.split(STAGE_SIX)[1] ?? "").split(SECTION_BREAK)[0].replace(WHITESPACE, " ");
const fixPrReview = readText("../../fix-pr-review/SKILL.md");
const rebind = sectionOf(fixPrReview, "Rebind the handoff");

test("E1: step 6 rebuilds every acceptance row at the fixed head before Update mode runs", () => {
  assert.deepEqual(
    missing(stageSix, [REBIND_STEP_ONE, "by running `dod-guard:submit-draft-pr <issue-number>` in Update mode"]),
    [],
  );
  assert.ok(
    stageSix.indexOf(REBIND_STEP_ONE) < stageSix.indexOf("in Update mode"),
    "the rebuild must come before the Update mode run",
  );
  assert.ok(stageSix.includes("For a structured issue, rebuild"), "the rebuild must be named for a structured issue");
  assert.ok(
    stageSix.includes("Update mode's post-push proof stops on rows still bound to the old head"),
    "the reason the rows are rebuilt must stay with the sentence",
  );
});

test("Keeps: the ordinary path rebuilds no handoff in the fix path, and Update mode still skips steps 1 and 2", () => {
  assert.deepEqual(missing(stageSix, ["On the ordinary path, which has no handoff, rebuild none."]), []);
  const update = sectionOf(readText("../../submit-draft-pr/SKILL.md"), "Update mode");
  assert.deepEqual(missing(update, ["On the ordinary path, steps 1 and 2 do not apply."]), []);
});

test("Keeps: every other complete-pr stop stays final in quick-pbi", () => {
  assert.deepEqual(
    missing(stageSix, [
      "`complete-pr` ends with `required_check_failed` naming it",
      "If the cause is not fixable, stop and report the failing job name.",
      "`conflict-triaged` and every other `complete-pr` stop stay final.",
    ]),
    [],
  );
  const failure = sectionOf(quickPbi, "Failure");
  assert.deepEqual(missing(failure, ["except for the two bounded recoveries in stages 3 and 6"]), []);
});

test("Keeps: fix-pr-review's Rebind the handoff steps 1 to 4 still read as they do", () => {
  const stepStarts = [
    "1. Save the current `## Implementation handoff` comment as the previous handoff",
    "replace every acceptance matrix row with its value observed at the pushed head in one or two sentences",
    "a row whose value is unchanged still takes the pushed head",
    "2. The carried rows are bound to the old head. Wait at the converged head",
    '3. Rewrite the checkpoint rows at the converged head as step 2 of "Update mode"',
    "in `skills/submit-draft-pr/SKILL.md` says",
    "4. Run `node <plugin-root>/skills/next-ticket/scripts/handoff-proof.mjs finalization",
    'The expected result is exit 0 with `{"outcome": "verified", "remainder": []}`',
  ];
  assert.deepEqual(missing(rebind, stepStarts), []);
});

test("Keeps: conflict triage still rebuilds the handoff by step 1 before Update mode", () => {
  const afterPush = sectionOf(readText("../../../standards/conflict-triage.md"), "After a push");
  assert.deepEqual(
    missing(afterPush, [
      'rebuilds the handoff at the new head by step 1 of "Rebind the handoff" in `skills/fix-pr-review/SKILL.md`',
      "observing every row again there",
      "update mode's post-push proof stops on rows bound to the old head",
    ]),
    [],
  );
});

test("Keeps: fix-pr-review names the quick-pbi fix path as a borrower of step 1 only", () => {
  assert.deepEqual(missing(rebind, ["and so does the required-check fix path of `skills/quick-pbi/SKILL.md`"]), []);
  assert.ok(rebind.includes("borrows step 1, and no other step"), "the borrow stays limited to step 1");
});

test("Keeps: a stale handoff with no new commit still goes to next-ticket's resume", () => {
  const update = sectionOf(readText("../../submit-draft-pr/SKILL.md"), "Structured-work convergence");
  assert.deepEqual(
    missing(update, [
      "report to the dispatcher that `dod-guard:next-ticket` owns the issue",
      "its Resume reads the handoff as `stale-handoff` and rebuilds it at this head with no new commit",
    ]),
    [],
  );
  const resume = readText("../../next-ticket/SKILL.md").replace(WHITESPACE, " ");
  assert.deepEqual(missing(resume, ["`stale-handoff`:", "Rebuild it at the tip. Add no commit, push nothing"]), []);
});

// Holds step 2 of "Early preflight checkpoint" to the list it must use. gh pr checks lists only checks that already
// exist, so a required job GitHub has not started (one that waits on another job) got no row and complete-pr then
// stopped on it. The step takes the contexts from the base branch's protection, the list complete-pr compares the
// rows with, and writes a pending row for each context that has no run yet. checkpoint-pending-rows.test.mjs runs
// the rows the step describes through the code that reads them.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const SECTION_BREAK = /\r?\n## /u;
const LINE_BREAK = /\r?\n/u;
const WHITESPACE = /\s+/gu;
const PROTECTION_READ = "gh api repos/{owner}/{repo}/branches/<base>/protection/required_status_checks";
// dod-guard's own required contexts. The skill ships to every repository, so none of them may appear in it.
const DOD_GUARD_ONLY = ["build-test", "plugin-config", "static-analysis", "package-integrity"];

function readSkill(relativePath) {
  return readFileSync(new URL(relativePath, import.meta.url), "utf8");
}

function sectionOf(markdown, heading) {
  return markdown.split(SECTION_BREAK).find((part) => part.split(LINE_BREAK)[0].trim() === heading) ?? "";
}

// Step 2 with its whitespace collapsed, or "" when the section has no such list item.
function stepTwo(markdown) {
  const item = sectionOf(markdown, "Early preflight checkpoint")
    .split(LINE_BREAK)
    .find((line) => line.startsWith("2. "));
  return (item ?? "").replace(WHITESPACE, " ");
}

function missing(text, fragments) {
  return fragments.filter((fragment) => !text.includes(fragment));
}

function sentence(...parts) {
  return parts.join(" ");
}

const skill = readSkill("../SKILL.md");
const step = stepTwo(skill);

test("step 2 exists, so every pin below reads the step and not an empty string", () => {
  assert.ok(step.startsWith("2. Record the base record and one row per required context."));
});

test("E1: step 2 reads the required contexts from the base branch's protection", () => {
  assert.deepEqual(
    missing(step, [
      sentence(`Read them with \`${PROTECTION_READ}\`,`, "the list that `complete-pr` compares the rows with"),
      "take each `checks[].context` (the `contexts` list when `checks` is empty)",
    ]),
    [],
  );
});

test("E1: step 2 no longer names gh pr checks --required as the list", () => {
  assert.equal(step.includes("--required"), false);
  assert.equal(step.includes("The required contexts are the ones `gh pr checks"), false);
  assert.equal(skill.includes("gh pr checks <number> --required"), false);
  assert.deepEqual(
    missing(step, ["Never take the list from `gh pr checks <number>`: it names only checks that already exist"]),
    [],
  );
});

test("E2: a required check with no run at the head gets a pending row", () => {
  assert.deepEqual(
    missing(step, [
      sentence(
        "A required check with no run at the head gets a `pending` row bound to the head",
        "with an empty run id and workflow.",
      ),
    ]),
    [],
  );
});

test("E2: the step neither waits for that check nor stops on it", () => {
  assert.deepEqual(
    missing(step, [
      "Do not wait for it to start and do not stop on it",
      sentence(
        "`dod-guard:complete-pr` refreshes a `pending` row bound to the head",
        "after it waits for the required checks",
      ),
      "a required check with no run at the head is no missing evidence, because it has its `pending` row",
    ]),
    [],
  );
});

test("E2: a context with no run stays out of the runs file and its row joins the printed rows", () => {
  assert.deepEqual(
    missing(step, [
      sentence(
        "Leave a context with no run out of that file,",
        "because the command reads each object's `event` and stops on one without it.",
      ),
      sentence(
        "write the printed rows and the `pending` rows together as one fenced `json` array,",
        "with one row for every required context",
      ),
    ]),
    [],
  );
});

test("E3: a failed read of the protection stops the step with the read error and no fallback list", () => {
  assert.deepEqual(
    missing(step, [
      "When that read fails, stop, write no checkpoint, and report the read error. There is no fallback list.",
    ]),
    [],
  );
});

test("Keeps: a workflow that protection does not require gets no row", () => {
  assert.deepEqual(
    missing(step, ["A workflow that protection does not list, such as CodeQL or GitGuardian, gets no row."]),
    [],
  );
});

test("Keeps: complete-pr refreshes a pending row bound to the verified head", () => {
  const completePr = sectionOf(readSkill("../../complete-pr/SKILL.md"), "Preflight checkpoint").replace(
    WHITESPACE,
    " ",
  );
  assert.deepEqual(
    missing(completePr, [
      sentence(
        "A `pending` row bound to the verified head is a snapshot that submit-draft-pr took",
        "while CI was still running, not a stop.",
      ),
      "refresh them before the row check",
      'rewrite the rows at the head that wait ended on by steps 1 and 2 of "Early preflight checkpoint"',
    ]),
    [],
  );
});

test("Keeps: runs of one workflow from different events collapse to the row that cites the pull_request run", () => {
  assert.deepEqual(
    missing(step, [
      sentence(
        "Runs of one workflow at one head from different events,",
        "such as CodeQL for `push` and for `pull_request`,",
        "collapse to one row that cites the `pull_request` run.",
      ),
      "node <plugin-root>/skills/next-ticket/scripts/collapse-context-runs.mjs --runs-file=<runs.json>",
    ]),
    [],
  );
});

test("Keeps: the checkpoint names none of dod-guard's own contexts, so another repository's list is its own", () => {
  const section = sectionOf(skill, "Early preflight checkpoint");
  assert.deepEqual(
    DOD_GUARD_ONLY.filter((context) => section.includes(context)),
    [],
  );
});

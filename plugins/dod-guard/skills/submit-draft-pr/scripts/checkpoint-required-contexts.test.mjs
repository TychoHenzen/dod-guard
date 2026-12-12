// Holds step 2 of "Early preflight checkpoint" to the list it must use. gh pr checks lists only checks that already
// exist, so a required job GitHub has not started (one that waits on another job) got no row and complete-pr then
// stopped on it. The step takes the contexts from the base branch's protection, the list complete-pr compares the
// rows with, and writes a pending row for each context that has no run yet.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { collapseContextRuns } from "../../../lib/context-runs.mjs";
import { checkpointRemainder } from "../../../lib/preflight-checkpoint.mjs";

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

const skill = readSkill("../SKILL.md");
const step = stepTwo(skill);

test("step 2 exists, so every pin below reads the step and not an empty string", () => {
  assert.ok(step.startsWith("2. Record the base record and one row per required context."));
});

test("E1: step 2 takes the required contexts from the base branch's protection, the list complete-pr compares", () => {
  assert.deepEqual(
    missing(step, [
      `Read them with \`${PROTECTION_READ}\`, the list that \`complete-pr\` compares the rows with`,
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

test("E2: a required check with no run at the head gets a pending row and the step neither waits nor stops", () => {
  assert.deepEqual(
    missing(step, [
      "A required check with no run at the head gets a `pending` row bound to the head with an empty run id and workflow.",
      "Do not wait for it to start and do not stop on it",
      "`dod-guard:complete-pr` refreshes a `pending` row bound to the head after it waits for the required checks",
      "a required check with no run at the head is no missing evidence, because it has its `pending` row",
    ]),
    [],
  );
});

test("E2: a context with no run stays out of the runs file, which the collapse command cannot read it from", () => {
  assert.deepEqual(
    missing(step, [
      "Leave a context with no run out of that file, because the command reads each object's `event` and stops on one without it.",
      "write the printed rows and the `pending` rows together as one fenced `json` array, with one row for every required context",
    ]),
    [],
  );
  const result = collapseContextRuns([{ context: "unit", state: "pending", runId: "", workflow: "" }]);
  assert.deepEqual(result, { rows: [], problems: ["run 1 is malformed"] });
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

test("Keeps: complete-pr refreshes a pending row bound to the verified head by rewriting the rows", () => {
  const completePr = sectionOf(readSkill("../../complete-pr/SKILL.md"), "Preflight checkpoint").replace(
    WHITESPACE,
    " ",
  );
  assert.deepEqual(
    missing(completePr, [
      "A `pending` row bound to the verified head is a snapshot that submit-draft-pr took while CI was still running, not a stop.",
      "refresh them before the row check",
      'rewrite the rows at the head that wait ended on by steps 1 and 2 of "Early preflight checkpoint"',
    ]),
    [],
  );
});

test("Keeps: runs of one workflow from different events still collapse to the row that cites the pull_request run", () => {
  assert.deepEqual(
    missing(step, [
      "Runs of one workflow at one head from different events, such as CodeQL for `push` and for `pull_request`, collapse to one row that cites the `pull_request` run.",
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

// A repository whose protection requires six contexts that dod-guard does not, two of them started at the head
// and one of those from both push and pull_request. The rows are what step 2 writes: the collapsed runs, then a
// pending row for each context with no run.
const HEAD = "abc1234";
const REF = "refs/heads/codex/1452-example";
const OTHER_SIX = ["lint", "unit", "integration", "e2e", "coverage", "docs"];
const LINT_RUN_ID = 101;
const UNIT_PUSH_RUN_ID = 201;
const UNIT_PULL_REQUEST_RUN_ID = 202;

function started(context, event, runId) {
  return {
    context,
    provider: "github-actions",
    workflow: "ci",
    runId,
    event,
    ref: REF,
    headSha: HEAD,
    state: "present",
  };
}

function notStarted(context) {
  return { context, provider: "", workflow: "", runId: "", ref: REF, headSha: HEAD, state: "pending" };
}

test("the rows step 2 writes give each of another repository's six contexts one row, and only the unstarted ones are pending", () => {
  const collapsed = collapseContextRuns([
    started("lint", "pull_request", LINT_RUN_ID),
    started("unit", "push", UNIT_PUSH_RUN_ID),
    started("unit", "pull_request", UNIT_PULL_REQUEST_RUN_ID),
  ]);
  assert.deepEqual(collapsed.problems, []);
  const rows = [...collapsed.rows, ...OTHER_SIX.filter((name) => name !== "lint" && name !== "unit").map(notStarted)];

  assert.deepEqual(
    rows.map((row) => row.context),
    OTHER_SIX,
  );
  assert.equal(rows.find((row) => row.context === "unit").runId, UNIT_PULL_REQUEST_RUN_ID);
  assert.deepEqual(checkpointRemainder(rows, HEAD), [
    "required context integration is pending",
    "required context e2e is pending",
    "required context coverage is pending",
    "required context docs is pending",
  ]);
});

// Holds the wording about a required check that has no run yet. Step 2 of "Early preflight checkpoint" writes it a
// pending row and neither waits for it nor stops on it, and complete-pr's "Preflight checkpoint" refreshes that row.
// checkpoint-pending-rows.test.mjs runs the rows through the code that reads them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { missing, readSkill, sectionOf, sentence, stepTwo, WHITESPACE } from "./harness/skill-text.mjs";

const step = stepTwo(readSkill("../SKILL.md"));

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

test("E2: with no run for any required context the collapse command is skipped, and the pending rows stand", () => {
  assert.deepEqual(
    missing(step, [
      sentence(
        "When no required context has a run at the head, skip the command,",
        "because an empty runs file makes it exit 1 with `no runs to collapse`,",
        "and write the `pending` rows alone.",
      ),
    ]),
    [],
  );
});

test("Keeps: complete-pr refreshes a pending row bound to the verified head", () => {
  const section = sectionOf(readSkill("../../complete-pr/SKILL.md"), "Preflight checkpoint");
  assert.deepEqual(
    missing(section.replace(WHITESPACE, " "), [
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

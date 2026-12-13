// Holds step 2 of "Early preflight checkpoint" to the list it must use. gh pr checks lists only checks that already
// exist, so a required job GitHub has not started (one that waits on another job) got no row and complete-pr then
// stopped on it. The step takes the contexts from the base branch's protection, the list complete-pr compares the
// rows with, and stops when that read fails.
import assert from "node:assert/strict";
import { test } from "node:test";
import { missing, readSkill, sectionOf, sentence, stepTwo } from "./harness/skill-text.mjs";

const PROTECTION_READ = "gh api repos/{owner}/{repo}/branches/<base>/protection/required_status_checks";
// dod-guard's own required contexts. The skill ships to every repository, so none of them may appear in it.
const DOD_GUARD_ONLY = ["build-test", "plugin-config", "static-analysis", "package-integrity"];

const skill = readSkill("../SKILL.md");
const step = stepTwo(skill);

test("step 2 exists, so every pin reads the step and not an empty string", () => {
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

test("Keeps: the checkpoint names none of dod-guard's own contexts, so another repository's list is its own", () => {
  const section = sectionOf(skill, "Early preflight checkpoint");
  assert.deepEqual(
    DOD_GUARD_ONLY.filter((context) => section.includes(context)),
    [],
  );
});

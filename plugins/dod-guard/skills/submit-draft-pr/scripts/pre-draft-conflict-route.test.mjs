// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { readFileSync } from "node:fs";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { test } from "node:test";

const SECTION_BREAK = /\r?\n## /;
const WHITESPACE = /\s+/g;
const MERGE_TREE = "git merge-tree --write-tree --name-only";

function readText(relativePath) {
  return readFileSync(new URL(relativePath, import.meta.url), "utf8");
}

// Assertions read one section, so a sentence that moves to another section stops satisfying its assertion.
function sectionOf(markdown, heading) {
  const section = markdown.split(SECTION_BREAK).find((part) => part.split("\n")[0].trim() === heading);
  // biome-ignore lint/suspicious/noMisplacedAssertion: Only test() bodies call this helper.
  assert.ok(section, `missing section: ${heading}`);
  return section.replace(WHITESPACE, " ");
}

function mentions(text, fragments) {
  for (const fragment of fragments) {
    // biome-ignore lint/suspicious/noMisplacedAssertion: Only test() bodies call this helper.
    assert.ok(text.includes(fragment), `missing: ${fragment}`);
  }
}

const defaults = readText("../../../standards/working-defaults.md").replace(WHITESPACE, " ");
const triage = readText("../../../standards/conflict-triage.md");
const skill = readText("../SKILL.md");
const goal = readText("../../goal-sdlc/SKILL.md").replace(WHITESPACE, " ");

test("working-defaults sends a pre-PR conflict to the owner standard, not to a stop", () => {
  assert.ok(!defaults.includes("stop with the conflicted paths on a merge conflict"));
  mentions(defaults, [
    'run `git merge --abort` and take the route in `standards/conflict-triage.md` under "Before the draft exists"',
  ]);
});

test("conflict-triage owns the route and has the cheap-tier dispatcher triage", () => {
  mentions(sectionOf(triage, "Before the draft exists"), [
    "runs `git merge --abort` on a conflict",
    MERGE_TREE,
    "opens the draft on the unmerged head",
    "writes no `## Preflight checkpoint`",
    "names the conflict under `Remainder`",
    "ends with `merge_conflict`, which reports the pull request, the head and the conflicted paths",
    "its dispatcher runs the triage",
    'handoff is rebuilt at the new head as "After a push" says',
    "Then the draft goes through `dod-guard:submit-draft-pr` update mode",
    "the repository owner decides",
  ]);
  mentions(sectionOf(triage, "Trigger and owner"), ["`dod-guard:submit-draft-pr` reports with `merge_conflict`"]);
  mentions(sectionOf(triage, "After a push"), [
    'rebuilds the handoff at the new head by step 1 of "Rebind the handoff"',
    "`dod-guard:review-pr` when the pull request has no review yet",
  ]);
});

test("submit-draft-pr opens the draft on a conflicting branch and skips the checkpoint", () => {
  mentions(sectionOf(skill, "Conflict with the default branch"), [
    MERGE_TREE,
    "is not a stop",
    "create or update the draft",
    "`- Remainder: merge conflict with <default branch>, triage pending`",
    'Skip "Early preflight checkpoint"',
    "skip its run lookup, wait, dispatch and stop",
    "Never rebase, force-push, or triage here",
    "reporting the pull request URL, the head, and the conflicted paths, with the result `merge_conflict`",
    "The dispatcher runs the triage on it as `standards/conflict-triage.md`",
    "rebuilds a structured PBI's handoff at the pushed head before update mode resumes",
  ]);
});

test("goal-sdlc has the main thread triage a conflicting draft that submit-draft-pr reports", () => {
  mentions(goal, [
    "A cheap submit-draft-pr run ends with `merge_conflict`",
    "a finished draft and not a failure. The main thread then runs conflict triage.",
  ]);
});

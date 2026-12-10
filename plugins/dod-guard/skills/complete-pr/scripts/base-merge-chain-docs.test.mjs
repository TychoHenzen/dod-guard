// Holds the skill text around base-merge-chain.mjs to the check and to the guards it must leave alone: complete-pr
// names each outcome with the exit code base-merge-chain.test.mjs pins, fix-pr-review's rebind admits this caller,
// and submit-draft-pr's update mode still refuses a pull request that is not a draft.
// biome-ignore-all lint/correctness/noNodejsModules: node:test reads the shipped skill files
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const SECTION_BREAK = /\r?\n## /u;
const WHITESPACE = /\s+/gu;
const UNMOVED_EXIT = 3;
const OUTCOMES = [
  ["base-merges", 0],
  ["refused", 1],
  ["unmoved", UNMOVED_EXIT],
];

// One section of a skill with its whitespace collapsed, or "" when no section has the heading.
function sectionOf(relativePath, heading) {
  const markdown = readFileSync(new URL(relativePath, import.meta.url), "utf8");
  const section = markdown.split(SECTION_BREAK).find((part) => part.split("\n")[0].trim() === heading);
  return (section ?? "").replace(WHITESPACE, " ");
}

function missing(text, fragments) {
  return fragments.filter((fragment) => !text.includes(fragment));
}

test("complete-pr runs the check and names each outcome with its exit code", () => {
  const section = sectionOf("../SKILL.md", "Head moved by an update from the base branch");
  const outcomes = OUTCOMES.map(([outcome, code]) => `Exit ${code}, outcome \`${outcome}\``);
  const fragments = [
    "node <skill-dir>/scripts/base-merge-chain.mjs --handoff-file=<handoff> --head-sha=<verified-head-sha>",
    'steps 1 to 3 of "Rebind the handoff" in `skills/fix-pr-review/SKILL.md`',
    "Never turn the pull request back into a draft",
    "Stop before any ready, auto-merge, CI dispatch, or merge",
    "Exit 2:",
  ];
  assert.deepEqual(missing(section, [...outcomes, ...fragments]), []);
});

test("fix-pr-review's rebind admits a head complete-pr found updated from the base branch", () => {
  const section = sectionOf("../../fix-pr-review/SKILL.md", "Rebind the handoff");
  assert.deepEqual(missing(section, ['"Head moved by an update from the base branch"']), []);
});

test("submit-draft-pr's update mode is for a draft, and its lookup refuses a pull request that is not one", () => {
  const update = sectionOf("../../submit-draft-pr/SKILL.md", "Update mode");
  const lookup = sectionOf("../../submit-draft-pr/SKILL.md", "Create or update the draft");
  assert.deepEqual(missing(update, ["Run this skill again on an existing draft whose head moved"]), []);
  const refusal = ["the one listed is not a draft", "do not convert, close, merge, or edit any of them"];
  assert.deepEqual(missing(lookup, refusal), []);
});

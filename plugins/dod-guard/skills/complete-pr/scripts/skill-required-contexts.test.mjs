import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// dod-guard's own required contexts and pointers to the file that lists them; none holds in another repository.
const DOD_GUARD_ONLY = [
  "build-test",
  "plugin-config",
  "static-analysis",
  "package-integrity",
  "AGENTS.md",
  "In this repository",
];
const LINE_BREAK = /\r?\n/;
const SECTION_BREAK = /\r?\n## /;
const skill = readFileSync(new URL("../SKILL.md", import.meta.url), "utf8");
const preflight = skill.split(SECTION_BREAK).find((part) => part.split(LINE_BREAK)[0] === "Preflight checkpoint");

// The skill ships to every repository that installs the plugin, so its
// checkpoint rows must come from that repository's base-branch protection.
test("the Preflight checkpoint names no repository's own required contexts", () => {
  assert.ok(preflight, "SKILL.md has no Preflight checkpoint section");
  assert.deepEqual(
    DOD_GUARD_ONLY.filter((fragment) => preflight.includes(fragment)),
    [],
  );
});

test("the Preflight checkpoint takes the required contexts from the base branch's protection", () => {
  assert.ok(preflight, "SKILL.md has no Preflight checkpoint section");
  assert.ok(preflight.includes("reads the authoritative list at run time from the base branch's protection"));
  assert.ok(preflight.includes("protection/required_status_checks"));
  assert.ok(preflight.includes("a row for each context that list names"));
});

const GATE_COMMAND = /handoff-proof\.mjs finalization [^`\n]*--protection-file=/u;
const rebind = readFileSync(new URL("../../fix-pr-review/SKILL.md", import.meta.url), "utf8");

// The proof makes no GitHub call, so a caller that skips the protection read cannot run the gate at all.
test("every finalization command in the skills passes the saved protection read", () => {
  const finalization = skill
    .split(SECTION_BREAK)
    .find((part) => part.split(LINE_BREAK)[0] === "Structured finalization proof");
  assert.ok(finalization, "SKILL.md has no Structured finalization proof section");
  assert.match(finalization, GATE_COMMAND);
  assert.ok(finalization.includes("protection/required_status_checks"));
  assert.match(rebind, GATE_COMMAND);
  for (const text of [skill, rebind]) {
    const commands = text.match(/handoff-proof\.mjs finalization [^`\n]*/gu) ?? [];
    assert.deepEqual(
      commands.filter((command) => !command.includes("--protection-file=")),
      [],
    );
  }
});

test("the Preflight checkpoint says the finalization proof compares the rows with protection", () => {
  assert.ok(preflight, "SKILL.md has no Preflight checkpoint section");
  assert.ok(preflight.includes("`--protection-file`"));
  assert.ok(preflight.includes("each required context that has no row"));
  assert.ok(preflight.includes("each row for a context that protection does not list"));
});

// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { readFileSync } from "node:fs";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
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

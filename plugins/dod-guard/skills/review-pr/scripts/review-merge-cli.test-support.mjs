import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { after } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("review-findings.mjs", import.meta.url));
const SKILL = readFileSync(new URL("../SKILL.md", import.meta.url), "utf8");
const FIXTURE = fileURLToPath(new URL("fixtures/pr-909/", import.meta.url));
const FILE = "plugins/dod-guard/skills/next-ticket/scripts/handoff-proof.test.mjs";
const HEAD = "0909".repeat(10);
const SLOT_INPUTS = ["unified0.diff", "pbi.json", "sub-issues.json"];
const INPUTS = ["scan.json", ...SLOT_INPUTS, "plan.json", "results.json", "answers.json"];
const OUTPUTS = ["violations.json", "candidates.json", "payload.json", "file-comments.json"];
const PLACEHOLDER = /<[^>]+>/;
const FLAG_START = / (?=--)/;
const REFUSED = /The merge pass output is refused; do not post: .*missing J id J2/;
const MERGED_PROBLEM = /^\*\*MAJOR\*\* The parse-error case asserts the whole result/;
const BOTH_LENSES = /Requirement: AC-1 \(review-pr-feature, review-pr-hygiene\)$/m;
const DROPPED = /Dropped|rule-misfire|S1/;

const dirs = [];
after(() => {
  for (const dir of dirs) {
    rmSync(dir, { recursive: true, force: true });
  }
});

// Every run writes into its own directory, so no test reads another's output.
// The map goes from each SKILL.md placeholder to the path that replaces it.
function scratch() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "review-merge-"));
  dirs.push(dir);
  const values = new Map([
    ["<full 40-character head SHA>", HEAD],
    ["<merge.json>", path.join(FIXTURE, "merge.json")],
  ]);
  for (const name of INPUTS) {
    values.set(`<${name}>`, path.join(FIXTURE, name));
  }
  for (const name of OUTPUTS) {
    values.set(`<${name}>`, path.join(dir, name));
  }
  return { dir, values };
}

// Runs the command line SKILL.md documents, with each placeholder filled in,
// so the test breaks when the skill tells an agent to run something else.
function documented(command, values, extra = []) {
  const prefix = `node "<skill-dir>/scripts/review-findings.mjs" ${command} `;
  const line = SKILL.split("\n")
    .map((text) => text.trim())
    .find((text) => text.startsWith(prefix));
  assert.ok(line, `SKILL.md documents no ${command} command line`);
  const fill = (flag) => flag.replace(PLACEHOLDER, (name) => values.get(name) ?? name);
  const flags = line.slice(prefix.length).split(FLAG_START).map(fill);
  const argv = [SCRIPT, command, ...flags, ...extra];
  return spawnSync(process.execPath, argv, { encoding: "utf8", shell: false });
}

function succeeds(result) {
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));

export { BOTH_LENSES, DROPPED, documented, FILE, FIXTURE, MERGED_PROBLEM, REFUSED, readJson, scratch, succeeds };

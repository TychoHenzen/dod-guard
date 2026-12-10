// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { readFileSync } from "node:fs";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { validateAcceptanceMatrix } from "./acceptance-matrix.mjs";
import { ACCEPTANCE_MATRIX_PATHS } from "./matrix-path-coverage.mjs";

const LINE_BREAK = /\r?\n/;
const read = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8").split(LINE_BREAK);

// A refinement written from these two passages alone must name every path the
// proof requires. The proof rejected such a body for `identity/authorization`
// while both passages listed only four paths, so the passages are held to the code.
// The slice stops at the first line that ends the passage, so a path named in
// another part of the file cannot hide a path dropped from the passage.
function passageFrom(lines, { startsWith, endsAt }) {
  const start = lines.findIndex((line) => line.startsWith(startsWith));
  if (start < 0) {
    throw new Error(`no passage starts with ${startsWith}`);
  }
  const passage = [lines[start]];
  for (const line of lines.slice(start + 1)) {
    if (endsAt(line)) {
      break;
    }
    passage.push(line);
  }
  return passage.join("\n");
}

const PASSAGES = Object.freeze({
  "skills/refine-backlog-item/SKILL.md, Acceptance rows": () =>
    passageFrom(read("../skills/refine-backlog-item/SKILL.md"), {
      startsWith: "**Acceptance rows.**",
      endsAt: (line) => line.startsWith("**"),
    }),
  "standards/project-workflow.md, planned-acceptance-matrix": () =>
    passageFrom(read("../standards/project-workflow.md"), {
      startsWith: "- `planned-acceptance-matrix`:",
      endsAt: (line) => line.trim() === "",
    }),
});

const namedPaths = (passage) => ACCEPTANCE_MATRIX_PATHS.filter((path) => passage.includes(`\`${path}\``));
const missingPaths = (passage) => ACCEPTANCE_MATRIX_PATHS.filter((path) => !namedPaths(passage).includes(path));

for (const [name, passage] of Object.entries(PASSAGES)) {
  test(`${name} names every path the refinement proof requires`, () => {
    assert.deepEqual(missingPaths(passage()), []);
  });

  test(`${name} fails the check when any one path name is removed`, () => {
    for (const path of ACCEPTANCE_MATRIX_PATHS) {
      const without = passage().replaceAll(`\`${path}\``, "`removed`");
      assert.deepEqual(missingPaths(without), [path]);
    }
  });
}

// One planned row per path the refine skill names, as the skill tells a writer to do.
function plannedRowsFromSkill() {
  const paths = namedPaths(PASSAGES["skills/refine-backlog-item/SKILL.md, Acceptance rows"]());
  return paths.map((path, index) => ({
    id: `row-${index + 1}`,
    contract: "AC-1",
    path,
    status: "pending",
    proof: `proof-${index + 1}`,
    expected: `expected-${index + 1}`,
    evidence: `evidence-${index + 1}`,
  }));
}

test("a planned matrix with one row per path the refine skill names passes the proof's path check", () => {
  const matrix = plannedRowsFromSkill();

  assert.equal(matrix.length, ACCEPTANCE_MATRIX_PATHS.length);
  assert.deepEqual(validateAcceptanceMatrix({ matrix, requiredContracts: ["AC-1"], mode: "planned" }).errors, []);
});

// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { existsSync, readFileSync } from "node:fs";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { join } from "node:path";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import * as fixture from "./harness/judge-plan.mjs";
import { withDir } from "./lib/review-findings-cli.test-support.mjs";
import { REVIEWERS } from "./lib/reviewer-results.mjs";

const { ANSWERS, F1, PLAN, R1, briefs, files, readJson, statuses } = fixture;
const part = (paths, lens) => readJson(join(paths.briefs, `${lens}.json`));

// Runs both steps in the order the skill names them.
function briefed(dir, options) {
  const paths = files(dir, options);
  const saved = statuses(paths, "--repaired=D1");
  assert.equal(saved.status, 0, saved.stderr);
  const written = briefs(paths);
  assert.equal(written.status, 0, written.stderr);
  return paths;
}

test("each brief part holds exactly its lens's slots and no other lens's question", () => {
  withDir((dir) => {
    const paths = briefed(dir);
    const held = (lens) =>
      part(paths, lens).slots.map((slot) => [slot.slot, (slot.questions ?? []).map((item) => item.id)]);
    assert.deepEqual(held("review-pr-feature"), [["criterion:1", ["F1"]]]);
    assert.deepEqual(held("review-pr-reliability"), [["criterion:1", ["R1"]]]);
    assert.deepEqual(held("review-pr-design"), [["file:src/host.mjs", ["D1"]]]);
    const excluded = { lens: "review-pr-hygiene", reason: fixture.TYPO_REASON };
    assert.deepEqual(part(paths, "review-pr-hygiene").slots, [{ slot: "file:docs/notes.md", excluded }]);
  });
});

test("a brief part shows each answer, or what was searched for an unanswered one", () => {
  withDir((dir) => {
    const paths = briefed(dir);
    const first = (lens) => part(paths, lens).slots[0].questions[0];
    const answer = { path: "src/host.mjs", line: 14, fact: fixture.PATTERN_FACT };
    assert.deepEqual(first("review-pr-feature"), { id: "F1", question: F1.question, status: "verified", ...answer });
    const gap = { files: R1.files, searched: fixture.SEARCHED };
    assert.deepEqual(first("review-pr-reliability"), { id: "R1", question: R1.question, status: "unanswered", ...gap });
    assert.equal(first("review-pr-design").status, "repaired");
  });
});

test("a brief part holds no conclusion, suspected defect, severity guess or earlier finding", () => {
  withDir((dir) => {
    const noise = { conclusion: "LEAK", suspected: "LEAK", severity: "LEAK", finding: "LEAK", review: "LEAK" };
    const noisy = (item) => ({ ...item, ...noise });
    const plan = PLAN.map((entry) =>
      entry.excluded
        ? noisy({ ...entry, excluded: noisy(entry.excluded) })
        : noisy({ ...entry, questions: entry.questions.map(noisy) }),
    );
    const paths = briefed(dir, { plan, answers: ANSWERS.map(noisy) });
    for (const lens of REVIEWERS) {
      assert.doesNotMatch(readFileSync(join(paths.briefs, `${lens}.json`), "utf8"), /LEAK|Risk of/, lens);
    }
  });
});

test("briefs refuses a plan whose statuses were never saved", () => {
  withDir((dir) => {
    const paths = files(dir);
    const result = briefs(paths);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Question F1 has no saved status.*Run the statuses command first/);
    assert.equal(existsSync(paths.briefs), false);
  });
});

test("briefs refuses a saved status that disagrees with the answers", () => {
  withDir((dir) => {
    const verified = (question) => ({ ...question, status: "verified" });
    const plan = PLAN.map((entry) =>
      entry.questions ? { ...entry, questions: entry.questions.map(verified) } : entry,
    );
    const result = briefs(files(dir, { plan }));
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Question R1 is saved as verified but its answer is unanswered/);
  });
});

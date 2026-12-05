// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { existsSync, readFileSync } from "node:fs";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { join } from "node:path";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { planHash } from "./lib/plan-hash.mjs";
import { run, withDir, write } from "./lib/review-findings-cli.test-support.mjs";

const HEAD = "e".repeat(40);
const PATTERN_FACT = "The pattern accepts any host that ends in example.com";
const SEARCHED = "src/host.mjs and test/host.test.mjs";
const TYPO_REASON = "Only a typo fix in prose";

const ask = (id, lens, question, files) => ({ id, lens, question, files, risk: `Risk probed by ${id}` });
const F1 = ask("F1", "review-pr-feature", "Which hosts does the pattern accept?", ["src/host.mjs"]);
const R1 = ask("R1", "review-pr-reliability", "Does a test reject a look-alike host?", ["test/host.test.mjs"]);
const D1 = ask("D1", "dod-guard:review-pr-design", "Which module owns the pattern?", ["src/host.mjs"]);
const PLAN = [
  { slot: "criterion:1", questions: [F1, R1] },
  { slot: "file:src/host.mjs", questions: [D1] },
  { slot: "file:docs/notes.md", excluded: { lens: "review-pr-hygiene", reason: TYPO_REASON } },
];
const ANSWERS = [
  { id: "F1", slot: "criterion:1", status: "answered", path: "src/host.mjs", line: 14, fact: PATTERN_FACT },
  { id: "R1", slot: "criterion:1", status: "unanswered", searched: SEARCHED },
  { id: "D1", slot: "file:src/host.mjs", status: "answered", path: "src/host.mjs", line: 3, fact: "It exports it" },
];

function files(dir, { plan = PLAN, answers = ANSWERS, hash = planHash(plan) } = {}) {
  return {
    plan: write(dir, "plan.json", plan),
    answers: write(dir, "answers.json", { planHash: hash, headSha: HEAD, answers }),
    briefs: join(dir, "briefs"),
  };
}

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const statuses = (paths, ...extra) => run(["statuses", `--plan=${paths.plan}`, `--answers=${paths.answers}`, ...extra]);
const briefs = (paths) =>
  run(["briefs", `--plan=${paths.plan}`, `--answers=${paths.answers}`, `--out-dir=${paths.briefs}`]);
const part = (paths, lens) => readJson(join(paths.briefs, `${lens}.json`));

function savedStatuses(paths) {
  const questions = readJson(paths.plan).flatMap((entry) => entry.questions ?? []);
  return Object.fromEntries(questions.map((question) => [question.id, question.status]));
}

// Runs both steps in the order the skill names them.
function briefed(dir, options) {
  const paths = files(dir, options);
  const saved = statuses(paths, "--repaired=D1");
  assert.equal(saved.status, 0, saved.stderr);
  const written = briefs(paths);
  assert.equal(written.status, 0, written.stderr);
  return paths;
}

test("statuses saves verified, repaired and unanswered per question and keeps the plan hash", () => {
  withDir((dir) => {
    const paths = files(dir);
    const result = statuses(paths, "--repaired=D1");
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(savedStatuses(paths), { F1: "verified", R1: "unanswered", D1: "repaired" });
    assert.equal(planHash(readJson(paths.plan)), planHash(PLAN));
    assert.deepEqual(JSON.parse(result.stdout), {
      plan: paths.plan,
      planHash: planHash(PLAN),
      verified: 1,
      repaired: 1,
      unanswered: 1,
    });
  });
});

test("statuses refuses a repair of an unanswered or unknown question and leaves the plan alone", () => {
  withDir((dir) => {
    const paths = files(dir);
    const result = statuses(paths, "--repaired=R1,X9");
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /--repaired names R1, X9, which is not an answered question/);
    assert.deepEqual(readJson(paths.plan), PLAN);
  });
});

test("statuses refuses answers from another plan", () => {
  withDir((dir) => {
    const paths = files(dir, { hash: "0".repeat(16) });
    const result = statuses(paths);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Answers file is stale: planHash/);
    assert.deepEqual(readJson(paths.plan), PLAN);
  });
});

test("statuses refuses an answers file that lacks a question", () => {
  withDir((dir) => {
    const paths = files(dir, { answers: ANSWERS.slice(1) });
    const result = statuses(paths);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /The answers file has no answer for F1/);
  });
});

test("each brief part holds exactly its lens's slots and no other lens's question", () => {
  withDir((dir) => {
    const paths = briefed(dir);
    const held = (lens) =>
      part(paths, lens).slots.map((slot) => [slot.slot, (slot.questions ?? []).map((question) => question.id)]);
    assert.deepEqual(held("review-pr-feature"), [["criterion:1", ["F1"]]]);
    assert.deepEqual(held("review-pr-reliability"), [["criterion:1", ["R1"]]]);
    assert.deepEqual(held("review-pr-design"), [["file:src/host.mjs", ["D1"]]]);
    assert.deepEqual(part(paths, "review-pr-hygiene"), {
      reviewer: "review-pr-hygiene",
      slots: [{ slot: "file:docs/notes.md", excluded: { lens: "review-pr-hygiene", reason: TYPO_REASON } }],
    });
  });
});

test("a brief part shows each answer, or the files searched for an unanswered one", () => {
  withDir((dir) => {
    const paths = briefed(dir);
    assert.deepEqual(part(paths, "review-pr-feature").slots[0].questions, [
      { id: "F1", question: F1.question, status: "verified", path: "src/host.mjs", line: 14, fact: PATTERN_FACT },
    ]);
    assert.deepEqual(part(paths, "review-pr-reliability").slots[0].questions, [
      { id: "R1", question: R1.question, status: "unanswered", files: R1.files, searched: SEARCHED },
    ]);
    assert.equal(part(paths, "review-pr-design").slots[0].questions[0].status, "repaired");
  });
});

test("a brief part holds no conclusion, suspected defect, severity guess or earlier finding", () => {
  withDir((dir) => {
    const noise = {
      conclusion: "LEAK-conclusion",
      suspected: "LEAK-defect",
      severity: "LEAK-severity",
      earlierFinding: "LEAK-finding",
      reviewerOutput: "LEAK-reviewer",
    };
    const plan = PLAN.map((entry) => {
      if (entry.excluded) {
        return { ...entry, ...noise, excluded: { ...entry.excluded, ...noise } };
      }
      return { ...entry, ...noise, questions: entry.questions.map((question) => ({ ...question, ...noise })) };
    });
    const paths = briefed(dir, { plan, answers: ANSWERS.map((answer) => ({ ...answer, ...noise })) });
    for (const lens of ["feature", "design", "reliability", "hygiene"]) {
      const text = readFileSync(join(paths.briefs, `review-pr-${lens}.json`), "utf8");
      assert.doesNotMatch(text, /LEAK|Risk probed/, lens);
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
    const plan = PLAN.map((entry) =>
      entry.questions ? { ...entry, questions: entry.questions.map((q) => ({ ...q, status: "verified" })) } : entry,
    );
    const result = briefs(files(dir, { plan }));
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Question R1 is saved as verified but its answer is unanswered/);
  });
});

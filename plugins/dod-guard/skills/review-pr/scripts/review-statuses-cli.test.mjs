// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { ANSWERS, files, PLAN, readJson, statuses } from "./harness/judge-plan.mjs";
import { planHash } from "./lib/plan-hash.mjs";
import { withDir } from "./lib/review-findings-cli.test-support.mjs";

function savedStatuses(paths) {
  const questions = readJson(paths.plan).flatMap((entry) => entry.questions ?? []);
  return Object.fromEntries(questions.map((question) => [question.id, question.status]));
}

// Every refusal must name its cause and leave the plan as the planner wrote it.
function refuses(options, flags, message) {
  withDir((dir) => {
    const paths = files(dir, options);
    const result = statuses(paths, ...flags);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, message);
    assert.deepEqual(readJson(paths.plan), PLAN);
  });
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

test("statuses refuses a repair of an unanswered or unknown question", () => {
  refuses({}, ["--repaired=R1,X9"], /--repaired names R1, X9, which is not an answered question/);
});

test("statuses refuses answers from another plan", () => {
  refuses({ hash: "0".repeat(16) }, [], /Answers file is stale: planHash/);
});

test("statuses refuses an answers file that lacks a question", () => {
  refuses({ answers: ANSWERS.slice(1) }, [], /The answers file has no answer for F1/);
});

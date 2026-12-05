// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { D1, F1, PLAN, R1 } from "./harness/judge-plan.mjs";
import { run, withDir, write } from "./lib/review-findings-cli.test-support.mjs";

const SLOTS = PLAN.map(({ slot }) => ({ slot }));

function checkPlan(dir, plan) {
  const flags = [
    `--slots=${write(dir, "slots.json", SLOTS)}`,
    `--violations=${write(dir, "violations.json", [])}`,
    `--plan=${write(dir, "plan.json", plan)}`,
  ];
  return run(["check-plan", ...flags]);
}

const withQuestions = (index, questions) => PLAN.map((entry, at) => (at === index ? { ...entry, questions } : entry));

test("check-plan refuses a question without risk, naming its slot and id", () => {
  withDir((dir) => {
    const { risk: _risk, ...bare } = F1;
    for (const question of [bare, { ...bare, risk: "  " }]) {
      const result = checkPlan(dir, withQuestions(0, [question, R1]));
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /Question F1 in slot criterion:1 needs a `risk` text/);
    }
    const passed = checkPlan(dir, PLAN);
    assert.equal(passed.status, 0, passed.stderr);
  });
});

test("edge questions of the reliability lens do not count toward the slot limit", () => {
  withDir((dir) => {
    const edge = (id, lens) => ({ ...R1, id, lens, edge: true });
    const reliability = ["E1", "E2"].map((id) => edge(id, "review-pr-reliability"));
    const passed = checkPlan(dir, withQuestions(1, [D1, { ...F1, id: "F2" }, ...reliability]));
    assert.equal(passed.status, 0, passed.stderr);
    const counted = [edge("F3", "review-pr-feature"), { ...R1, id: "R3" }];
    for (const third of counted) {
      const result = checkPlan(dir, withQuestions(1, [D1, { ...F1, id: "F2" }, third]));
      assert.match(result.stderr, /Slot file:src\/host\.mjs has 3 questions; the limit is 2/);
    }
  });
});

import assert from "node:assert/strict";
import test from "node:test";
import { planCoverageRemainder } from "./step-plan-coverage.mjs";
import { readStepPlans } from "./step-plan-parse.mjs";
import { proxyRemainder } from "./step-plan-proxy.mjs";

const TWO_TASKS = [{ id: "task-1" }, { id: "task-2" }];
const WORDED = "## Step plan: task-2 (v2)";
const WORDED_REPORT = [
  `"${WORDED}" is not read as a step plan heading;`,
  "write '## Step plan: <task-id>' with nothing after the id",
].join(" ");
const NO_TASK_2 = "task task-2 has no step plan: the plans file holds no '## Step plan: task-2' heading";
const MORE_THAN_ONE_COMMIT = /more than one Commit line/u;

const plan = (heading, file, commit) => `${heading}\nFile: ${file}\nCommit: ${commit} (#1)\n`;
const ORDINARY_1 = plan("## Step plan: task-1", "a.mjs", "one");
const report = (tasks, text) => {
  const planSet = readStepPlans(text);
  return [...planCoverageRemainder(tasks, planSet), ...proxyRemainder(planSet.plans)];
};

test("a plan heading with words after the id is no plan and takes none of the lines below it", () => {
  const { plans, unreadable } = readStepPlans(ORDINARY_1 + plan(WORDED, "b.mjs", "two"));

  assert.deepEqual(unreadable, [WORDED]);
  assert.equal(plans.length, 1);
  assert.deepEqual(
    [plans[0].task, plans[0].files, plans[0].commit, plans[0].errors],
    ["task-1", ["a.mjs"], "one (#1)", []],
  );
});

test("E1: reports the worded heading and no Commit line of the plan above it", () => {
  const remainder = report(TWO_TASKS, ORDINARY_1 + plan(WORDED, "b.mjs", "two"));

  assert.deepEqual(remainder, [WORDED_REPORT, NO_TASK_2]);
  assert.equal(remainder.filter((line) => MORE_THAN_ONE_COMMIT.test(line)).length, 0);
});

test("a heading with nothing after the colon, or a second word, is reported as written and trimmed", () => {
  const text = `${ORDINARY_1}## Step plan:\nFile: b.mjs\n## Step plan: task-2 v2  \nFile: c.mjs\n`;

  assert.deepEqual(readStepPlans(text).unreadable, ["## Step plan:", "## Step plan: task-2 v2"]);
});

test("an ordinary heading after a worded one starts a plan that is read as usual", () => {
  const text = `${ORDINARY_1}${plan(WORDED, "b.mjs", "two")}${plan("## Step plan: task-3", "c.mjs", "three")}`;
  const { plans, unreadable } = readStepPlans(text);

  assert.deepEqual(
    plans.map((each) => [each.task, each.files, each.commit]),
    [
      ["task-1", ["a.mjs"], "one (#1)"],
      ["task-3", ["c.mjs"], "three (#1)"],
    ],
  );
  assert.deepEqual(unreadable, [WORDED]);
});

test("E2: reports a task of the list that has no plan, and nothing else for an ordinary plan", () => {
  assert.deepEqual(report(TWO_TASKS, ORDINARY_1), [NO_TASK_2]);
});

test("a plans file that holds only a worded heading reports the line and each task of the list", () => {
  const remainder = report(TWO_TASKS, plan(WORDED, "b.mjs", "two"));

  assert.deepEqual(remainder, [
    WORDED_REPORT,
    "task task-1 has no step plan: the plans file holds no '## Step plan: task-1' heading",
    NO_TASK_2,
  ]);
});

test("Keeps: ordinary plans, one for each task of the list, report nothing", () => {
  assert.deepEqual(report(TWO_TASKS, ORDINARY_1 + plan("## Step plan: task-2", "b.mjs", "two")), []);
});

test("Keeps: a task id that appears twice gets the existing message and is not also reported as missing", () => {
  const twice = ORDINARY_1 + ORDINARY_1.replace("task-1", "task-2") + ORDINARY_1.replace("task-1", "task-2");

  assert.deepEqual(report(TWO_TASKS, twice), [
    "step plan task-2 appears more than once; keep only its newest accepted comment",
  ]);
});

test("Keeps: a list with no task takes task-1, so one ordinary task-1 plan reports nothing", () => {
  assert.deepEqual(report([], ORDINARY_1), []);
  assert.deepEqual(report([], plan("## Step plan: task-2", "b.mjs", "two")), [
    "task task-1 has no step plan: the plans file holds no '## Step plan: task-1' heading",
  ]);
});

test("a task entry with no usable id is left to the convergence proof", () => {
  assert.deepEqual(report([{ id: "task-1" }, { title: "no id" }, null], ORDINARY_1), []);
  assert.deepEqual(report([{ title: "no id" }], ORDINARY_1), []);
});

test("a task id written with spaces around it is judged under its trimmed id", () => {
  const padded = [{ id: "task-1" }, { id: " task-2 " }];

  assert.deepEqual(report(padded, ORDINARY_1 + plan("## Step plan: task-2", "b.mjs", "two")), []);
  assert.deepEqual(report(padded, ORDINARY_1), [NO_TASK_2]);
});

test("a task listed twice with no plan is reported once, under its trimmed id", () => {
  const twice = [{ id: "task-1" }, { id: "task-2" }, { id: " task-2" }];

  assert.deepEqual(report(twice, ORDINARY_1), [NO_TASK_2]);
});

test("a task entry whose id is only spaces is left to the convergence proof", () => {
  assert.deepEqual(report([{ id: "task-1" }, { id: "   " }], ORDINARY_1), []);
});

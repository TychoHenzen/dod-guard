import { readJsonFile } from "../../../../lib/read-text.mjs";
import { requirePlan } from "./plan-slots.mjs";
import { requireScannerQuestions } from "./scanner-plan.mjs";

// The planner does not know the status field, which the investigation step
// fills in later, so a missing one is filled before the plan shape is checked.
// A plan or entry of the wrong shape passes through for requirePlan to report.
function questionWithStatus(question) {
  const isObject = question && typeof question === "object";
  return isObject && question.status === undefined ? { ...question, status: "verified" } : question;
}

function entryWithStatus(entry) {
  if (!Array.isArray(entry?.questions)) {
    return entry;
  }
  return { ...entry, questions: entry.questions.map(questionWithStatus) };
}

function withStatus(plan) {
  return Array.isArray(plan) ? plan.map(entryWithStatus) : plan;
}

function countQuestions(plan) {
  return plan.reduce((sum, entry) => sum + (Array.isArray(entry.questions) ? entry.questions.length : 0), 0);
}

// Applies the same checks as the build to a fresh plan, so a planner mistake
// is named before any judge runs. It writes nothing.
function checkPlan(args) {
  const slots = readJsonFile(args.slots);
  const violations = readJsonFile(args.violations);
  const plan = withStatus(readJsonFile(args.plan));
  requirePlan(plan, slots);
  requireScannerQuestions(plan, violations);
  return {
    slots: slots.length,
    questions: countQuestions(plan),
    exclusions: plan.filter((entry) => entry.excluded !== undefined).length,
  };
}

export { checkPlan };

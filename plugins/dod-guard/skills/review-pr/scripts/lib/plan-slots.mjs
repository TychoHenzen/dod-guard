import { canonicalLens, requireEntryShape } from "./plan-entry.mjs";
import { isEdgeQuestion, requireQuestion } from "./plan-question.mjs";
import { REVIEWERS } from "./reviewer-results.mjs";

function entryLenses(entry) {
  const lenses = entry.excluded ? [entry.excluded.lens] : entry.questions.map((question) => question.lens);
  return lenses.map(canonicalLens);
}

// A slot holds at most two questions besides edge questions, so the
// investigation stays sized to the diff.
const MAX_QUESTIONS_PER_SLOT = 2;

// ASSUMPTION: every lens needs a question or an exclusion, and a slot holds
// questions or one exclusion, so a plan with fewer slots than half the lenses
// (a diff that only trims kept files, with one criterion, gives one slot) may
// put more than two questions on a slot, up to what covering every lens needs.
function questionLimit(slotCount) {
  return Math.max(MAX_QUESTIONS_PER_SLOT, Math.ceil(REVIEWERS.length / Math.max(slotCount, 1)));
}

function requireQuestionCount(slot, questions, limit) {
  const { length } = questions.filter((question) => !isEdgeQuestion(question));
  if (length > limit) {
    throw new Error(`Slot ${slot} has ${length} questions; the limit is ${limit}`);
  }
}

function requirePlanEntries(plan, generated) {
  const limit = questionLimit(generated.size);
  const planned = new Set();
  const ids = new Set();
  for (const entry of plan) {
    const slot = entry?.slot;
    if (!generated.has(slot)) {
      throw new Error(`Plan slot ${JSON.stringify(slot ?? null)} was not generated ` + "from the diff and the PBI");
    }
    // ASSUMPTION: one plan entry per slot; two entries would leave the slot
    // block and the lens assignment ambiguous.
    if (planned.has(slot)) {
      throw new Error(`Plan slot ${slot} appears more than once`);
    }
    planned.add(slot);
    requireEntryShape(entry);
    const questions = entry.questions ?? [];
    requireQuestionCount(slot, questions, limit);
    for (const question of questions) {
      requireQuestion(question, slot, ids);
    }
  }
  return planned;
}

function requireEveryLens(plan) {
  // Each judge needs at least one assigned slot to rule on.
  const idle = REVIEWERS.filter((lens) => !plan.some((entry) => entryLenses(entry).includes(lens)));
  if (idle.length > 0) {
    throw new Error(`No question or exclusion for ${idle.join(", ")}`);
  }
}

// The planner fills the slots the script generated; it cannot add, drop, or
// rename one.
function requirePlan(plan, slots) {
  if (!Array.isArray(plan)) {
    throw new Error("The review plan must be a JSON array");
  }
  const planned = requirePlanEntries(plan, new Set(slots.map((item) => item.slot)));
  const missing = slots.map((item) => item.slot).filter((slot) => !planned.has(slot));
  if (missing.length > 0) {
    throw new Error(`Slots missing from the plan: ${missing.join(", ")}`);
  }
  requireEveryLens(plan);
}

// Maps each lens to the slots its judge must rule on: a slot with a question of
// that lens, or an exclusion that names it. Call only after requirePlan.
function slotsByLens(plan) {
  const byLens = new Map(REVIEWERS.map((lens) => [lens, new Set()]));
  for (const entry of plan) {
    for (const lens of entryLenses(entry)) {
      byLens.get(lens).add(entry.slot);
    }
  }
  return byLens;
}

export { requirePlan, slotsByLens };

// biome-ignore lint/correctness/noNodejsModules: This skill helper runs under Node.js.
import { mkdirSync } from "node:fs";
// biome-ignore lint/correctness/noNodejsModules: This skill helper runs under Node.js.
import { join } from "node:path";
import { readJsonFile } from "../../../../lib/read-text.mjs";
import { requireDraftPlan } from "./draft-plan.mjs";
import { judgeBriefs } from "./judge-briefs.mjs";
import { planArray, writeJson } from "./plan-files.mjs";
import { withStatuses } from "./question-statuses.mjs";
import { planHash, requireFreshAnswers } from "./review-batches.mjs";

function planAndAnswers(args) {
  const plan = planArray(args.plan);
  requireDraftPlan(plan);
  const answers = readJsonFile(args.answers);
  requireFreshAnswers(answers, plan);
  return { plan, answers };
}

function statuses(args) {
  const { plan, answers } = planAndAnswers(args);
  const repaired = (args.repaired ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  const saved = withStatuses(plan, answers, repaired);
  writeJson(args.plan, saved);
  const questions = saved.flatMap((entry) => entry.questions ?? []);
  const count = (status) => questions.filter((question) => question.status === status).length;
  return {
    plan: args.plan,
    planHash: planHash(saved),
    verified: count("verified"),
    repaired: count("repaired"),
    unanswered: count("unanswered"),
  };
}

function writePart(dir, part) {
  const file = join(dir, `${part.reviewer}.json`);
  writeJson(file, part);
  return { lens: part.reviewer, file, slots: part.slots.map(({ slot }) => slot) };
}

// One file per lens, which the review owner pastes whole into that judge's
// brief.
function briefs(args) {
  const { plan, answers } = planAndAnswers(args);
  const parts = judgeBriefs(plan, answers);
  mkdirSync(args["out-dir"], { recursive: true });
  return { briefs: parts.map((part) => writePart(args["out-dir"], part)) };
}

export { briefs, statuses };

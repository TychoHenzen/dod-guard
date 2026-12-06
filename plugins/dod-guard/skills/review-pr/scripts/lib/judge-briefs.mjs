import { canonicalLens } from "./plan-entry.mjs";
import { STATUSES } from "./plan-question.mjs";
import { answersByQuestion } from "./question-statuses.mjs";
import { REVIEWERS } from "./reviewer-results.mjs";

function statusProblem(question, answer) {
  if (!STATUSES.includes(question.status)) {
    return "has no saved status";
  }
  const agrees = (question.status === "unanswered") === (answer.status === "unanswered");
  return agrees ? null : `is saved as ${question.status} but its answer is ${answer.status}`;
}

// A status that disagrees with the answers means the statuses command has not
// run on these answers, and a judge would be told the wrong thing.
function requireSavedStatuses(plan, byId) {
  const problems = plan
    .flatMap((entry) => entry.questions ?? [])
    .map((question) => [question.id, statusProblem(question, byId.get(question.id))])
    .filter(([, problem]) => problem !== null)
    .map(([id, problem]) => `Question ${id} ${problem}`);
  if (problems.length > 0) {
    throw new Error(`${problems.join("; ")}. Run the statuses command first`);
  }
}

// Only the fields listed here reach a judge, so no other key a planner or an
// investigator added, such as the targeted risk or a severity guess, does.
function briefQuestion(question, answer) {
  const asked = { id: question.id, question: question.question, status: question.status };
  // The judge settles an unanswered question from the files it names.
  if (answer.status === "unanswered") {
    return { ...asked, files: question.files, searched: answer.searched };
  }
  return { ...asked, path: answer.path, line: answer.line, fact: answer.fact };
}

// The slot as one lens sees it: nothing when the slot is not assigned to it.
function briefSlot(entry, lens, byId) {
  if (entry.excluded) {
    const excluded = { lens, reason: entry.excluded.reason };
    return canonicalLens(entry.excluded.lens) === lens ? [{ slot: entry.slot, excluded }] : [];
  }
  const questions = entry.questions
    .filter((question) => canonicalLens(question.lens) === lens)
    .map((question) => briefQuestion(question, byId.get(question.id)));
  return questions.length > 0 ? [{ slot: entry.slot, questions }] : [];
}

function judgeBriefs(plan, answers) {
  const byId = answersByQuestion(plan, answers);
  requireSavedStatuses(plan, byId);
  return REVIEWERS.map((reviewer) => ({
    reviewer,
    slots: plan.flatMap((entry) => briefSlot(entry, reviewer, byId)),
  }));
}

export { judgeBriefs };

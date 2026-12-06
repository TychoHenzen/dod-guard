// The answers file records what the investigators found, but not whether an
// answer needed the one repair, so the caller names the repaired questions.

const ANSWER_STATUSES = new Set(["answered", "unanswered"]);

// `answers` already checks coverage, so this only stops a hand-edited file from
// silently dropping a question's status or answer.
function answersByQuestion(plan, answers) {
  const byId = new Map((answers.answers ?? []).map((answer) => [answer?.id, answer]));
  const missing = plan
    .flatMap((entry) => entry.questions ?? [])
    .filter((question) => !ANSWER_STATUSES.has(byId.get(question.id)?.status))
    .map((question) => question.id);
  if (missing.length > 0) {
    throw new Error(`The answers file has no answer for ${missing.join(", ")}`);
  }
  return byId;
}

function requireRepairable(plan, byId, repaired) {
  const asked = new Set(plan.flatMap((entry) => (entry.questions ?? []).map((question) => question.id)));
  const wrong = repaired.filter((id) => !(asked.has(id) && byId.get(id).status === "answered"));
  if (wrong.length > 0) {
    throw new Error(`--repaired names ${wrong.join(", ")}, which is not an answered question of this plan`);
  }
}

function statusOf(answer, repaired) {
  if (answer.status === "unanswered") {
    return "unanswered";
  }
  return repaired.has(answer.id) ? "repaired" : "verified";
}

// A new plan with one status on every question; the other keys stay as written.
function withStatuses(plan, answers, repairedIds) {
  const byId = answersByQuestion(plan, answers);
  requireRepairable(plan, byId, repairedIds);
  const repaired = new Set(repairedIds);
  return plan.map((entry) => {
    if (!entry.questions) {
      return entry;
    }
    const questions = entry.questions.map((question) => ({
      ...question,
      status: statusOf(byId.get(question.id), repaired),
    }));
    return { ...entry, questions };
  });
}

export { answersByQuestion, withStatuses };

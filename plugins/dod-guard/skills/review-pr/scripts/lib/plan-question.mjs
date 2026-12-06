import { canonicalLens, isReviewerLens, oneLine } from "./plan-entry.mjs";

// After the main thread checks an investigator's answer, a question is
// verified, verified after the one allowed repair, or reported as not
// answerable from the repository.
const STATUSES = Object.freeze(["verified", "repaired", "unanswered"]);

// A question fits one 240-character line of the review body. A scanner check
// question is exempt: it must carry every violation's rule, line, and message
// for its file, so its length grows with the violation count.
const MAX_QUESTION_CHARS = 240;

function isScannerQuestion(question) {
  return Array.isArray(question.scanner) && question.scanner.length > 0;
}

// The planner asks one edge question per changed parser or matcher, so a file
// can need more of them than the per-slot limit leaves room for.
function isEdgeQuestion(question) {
  return question?.edge === true && canonicalLens(question.lens) === "review-pr-reliability";
}

function namesFiles(question) {
  return (
    Array.isArray(question?.files) && question.files.length > 0 && question.files.every((file) => oneLine(file) !== "")
  );
}

function isCompleteQuestion(question) {
  return (
    isReviewerLens(question?.lens) &&
    oneLine(question?.id) !== "" &&
    oneLine(question?.question) !== "" &&
    namesFiles(question) &&
    STATUSES.includes(question?.status)
  );
}

function requireComplete(question, slot) {
  if (!isCompleteQuestion(question)) {
    throw new Error(
      `Question ${JSON.stringify(question?.id ?? null)} in slot ${slot} ` +
        "needs an id, a reviewer lens, a question, a files list, " +
        `and a status of ${STATUSES.join(", ")}`,
    );
  }
}

// The planner once invented this key because nothing named it, so a question
// without one is refused rather than probing no stated failure.
function requireRisk(question, slot) {
  if (oneLine(question.risk) === "") {
    throw new Error(
      `Question ${oneLine(question.id)} in slot ${slot} needs a \`risk\` text that names the failure it probes`,
    );
  }
}

function requireLength(question, slot) {
  const { length } = oneLine(question.question);
  if (length > MAX_QUESTION_CHARS && !isScannerQuestion(question)) {
    throw new Error(
      `Question ${oneLine(question.id)} in slot ${slot} is ${length} characters; the limit is ${MAX_QUESTION_CHARS}`,
    );
  }
}

function requireQuestion(question, slot, ids) {
  requireComplete(question, slot);
  requireRisk(question, slot);
  requireLength(question, slot);
  const id = oneLine(question.id);
  if (ids.has(id)) {
    throw new Error(`Question ${id} appears more than once`);
  }
  ids.add(id);
}

export { isEdgeQuestion, requireQuestion, STATUSES };

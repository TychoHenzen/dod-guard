import { REVIEWERS } from "./reviewer-results.mjs";

// The Agent tool names a reviewer `dod-guard:review-pr-feature`, so a planner
// that copies that name into `lens` is right and the plan must accept it.
const AGENT_PREFIX = "dod-guard:";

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

function oneLine(value) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

// The bare reviewer name that REVIEWERS holds; any other value passes through.
function canonicalLens(lens) {
  return typeof lens === "string" && lens.startsWith(AGENT_PREFIX) ? lens.slice(AGENT_PREFIX.length) : lens;
}

function isReviewerLens(lens) {
  return REVIEWERS.includes(canonicalLens(lens));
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

function isCompleteExclusion(excluded) {
  return isReviewerLens(excluded?.lens) && oneLine(excluded?.reason) !== "";
}

// A slot ends the plan with questions or with one exclusion, never both and
// never neither.
function entryKind(entry) {
  const asked = entry.questions !== undefined;
  if (asked === (entry.excluded !== undefined)) {
    throw new Error(
      `Slot ${entry.slot} has ${asked ? "both questions and an exclusion" : "neither questions nor an exclusion"}`,
    );
  }
  return asked ? "questions" : "excluded";
}

const REQUIRE_KIND = {
  excluded(entry) {
    if (!isCompleteExclusion(entry.excluded)) {
      throw new Error(`The exclusion for slot ${entry.slot} needs a reviewer lens and a reason`);
    }
  },
  questions(entry) {
    if (!(Array.isArray(entry.questions) && entry.questions.length > 0)) {
      throw new Error(`Slot ${entry.slot} needs a non-empty questions array`);
    }
  },
};

function requireEntryShape(entry) {
  REQUIRE_KIND[entryKind(entry)](entry);
}

function requireQuestion(question, slot, ids) {
  if (!isCompleteQuestion(question)) {
    throw new Error(
      `Question ${JSON.stringify(question?.id ?? null)} in slot ${slot} ` +
        "needs an id, a reviewer lens, a question, a files list, " +
        `and a status of ${STATUSES.join(", ")}`,
    );
  }
  const id = oneLine(question.id);
  if (oneLine(question.risk) === "") {
    throw new Error(`Question ${id} in slot ${slot} needs a \`risk\` text that names the failure it probes`);
  }
  const { length } = oneLine(question.question);
  if (length > MAX_QUESTION_CHARS && !isScannerQuestion(question)) {
    throw new Error(`Question ${id} in slot ${slot} is ${length} characters; the limit is ${MAX_QUESTION_CHARS}`);
  }
  if (ids.has(id)) {
    throw new Error(`Question ${id} appears more than once`);
  }
  ids.add(id);
}

export { canonicalLens, isEdgeQuestion, oneLine, requireEntryShape, requireQuestion, STATUSES };

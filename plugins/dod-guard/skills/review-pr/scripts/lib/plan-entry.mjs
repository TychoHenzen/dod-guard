import { REVIEWERS } from "./reviewer-results.mjs";

// The Agent tool names a reviewer `dod-guard:review-pr-feature`, so a planner
// that copies that name into `lens` is right and the plan must accept it.
const AGENT_PREFIX = "dod-guard:";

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

export { canonicalLens, isReviewerLens, oneLine, requireEntryShape };

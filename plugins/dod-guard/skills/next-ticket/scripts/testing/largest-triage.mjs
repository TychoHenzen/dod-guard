// The largest `## Conflict triage` record lib/triage-limits.mjs lets through, from the real renderer,
// for handoff-cap.test.mjs: every count at its limit and every varying line at the line limit.
import { TRIAGE_LIMITS } from "../../../../lib/triage-limits.mjs";
import { buildTriageRecord } from "../../../complete-pr/scripts/lib/triage-record.mjs";

const SHA_LENGTH = 40;
const HEAD = "f".repeat(SHA_LENGTH);
const STOP = "unresolvable_paths";

// A string of the length that makes render(fill) exactly limit characters long.
function filled(limit, render) {
  return "y".repeat(limit - render("").length);
}

function many(count, make) {
  return Array.from({ length: count }, (_, at) => make(at));
}

const fullLine = (render) => filled(TRIAGE_LIMITS.line, render);
const longPath = (at) => `${at}`.padEnd(TRIAGE_LIMITS.path, "p");
const conflictLine = (at, questions) => `- \`${longPath(at)}\` (source): take-branch, basis B1, questions ${questions}`;

// The generated paths share one line of the record whose size is fixed but for their count, and the
// undecided form is the longer one. ASSUMPTION: no merge conflicts in more generated paths than this.
const GENERATED_PATHS = 99_999;
const generatedPath = (at) => `dist/out-${at}.js`;

function conflictEntries() {
  return {
    conflicts: [
      ...many(TRIAGE_LIMITS.conflicts, (at) => ({ class: "source", code: "UU", path: longPath(at) })),
      ...many(GENERATED_PATHS, (at) => ({ class: "generated", code: "UU", path: generatedPath(at) })),
    ],
    decisions: many(TRIAGE_LIMITS.conflicts, (at) => ({
      basis: "B1",
      decision: "take-branch",
      path: longPath(at),
      questionIds: [fullLine((text) => conflictLine(at, text))],
    })),
  };
}

function judgedEntries() {
  return {
    answers: many(TRIAGE_LIMITS.answers, (at) => ({
      citation: "a:1",
      fact: fullLine((text) => `- Q${at}: ${text} (a:1)`),
      id: `Q${at}`,
    })),
    bases: many(TRIAGE_LIMITS.bases, (at) => ({ id: `B${at}`, text: fullLine((text) => `- B${at}: ${text}`) })),
    verification: many(TRIAGE_LIMITS.verification, (at) => ({
      name: `c${at}`,
      result: fullLine((text) => `- c${at}: ${text}`),
    })),
  };
}

function largestTriage() {
  return buildTriageRecord({
    ...conflictEntries(),
    ...judgedEntries(),
    mergeSha: HEAD,
    recordedBase: HEAD,
    stop: {
      stop: STOP,
      decisionNeeded: fullLine((text) => `- Decision needed: ${text}`),
      reason: fullLine((text) => `- Stop: ${STOP}: ${text}`),
    },
    trustedHead: HEAD,
  });
}

export { filled, largestTriage };

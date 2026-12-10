import { evaluateConvergence } from "../../next-ticket/scripts/structured-workflow-proof.mjs";

const hasText = (value) => typeof value === "string" && value.trim().length > 0;

const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

function headRemainder(handoff) {
  return hasText(handoff.headSha) ? [] : ["finalization needs an exact pushed head"];
}

// Finalization runs after the push and before the pull request is readied or
// merged, so it can stop a merge and is always post-push convergence: the
// lens-row rules come from evaluateConvergence on the observed matrix at the
// exact pushed head. A planned matrix from the issue body is not
// acceptance evidence here, and a missing head stops instead of falling back
// to the pre-push checks.
export function evaluateStructuredFinalization(handoff) {
  if (!isRecord(handoff)) {
    return {
      outcome: "actionable remainder",
      remainder: ["finalization handoff must be an object"],
      sections: {},
      nextAction: null,
      nextStep: "stop",
    };
  }
  const convergence = evaluateConvergence({ ...handoff, plannedAcceptanceMatrix: null });
  if (convergence.outcome === "ordinary") {
    return {
      ...convergence,
      outcome: "actionable remainder",
      remainder: ["structured finalization cannot use the ordinary delivery path"],
      nextStep: "stop",
    };
  }
  const remainder = [...convergence.remainder, ...headRemainder(handoff)];
  const verified = remainder.length === 0;
  return {
    ...convergence,
    outcome: verified ? "verified" : "actionable remainder",
    remainder,
    nextStep: verified ? "project-status.mjs" : "stop",
  };
}

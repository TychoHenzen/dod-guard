import { objectId } from "./conflict-triage-checkout.mjs";
import { findGenerator } from "./conflict-triage-generators.mjs";

const DECISIONS = new Set(["take-branch", "take-base", "combine", "regenerate"]);

// The judge states each basis once in bases, as { id, text }, and a decision
// cites one by id, so the record writes a shared basis once. A decision whose
// basis names no stated basis with text has no basis.
function statedBases(bases) {
  if (!Array.isArray(bases)) {
    return new Set();
  }
  const stated = bases.filter((basis) => typeof basis?.id === "string" && String(basis.text ?? "").trim() !== "");
  return new Set(stated.map((basis) => basis.id));
}

function decisionVisible(decision, ids) {
  switch (decision) {
    case "take-branch":
      return ids.resolved === ids.branch;
    case "take-base":
      return ids.resolved === ids.base;
    default:
      return ids.resolved !== null && ids.resolved !== ids.branch && ids.resolved !== ids.base;
  }
}

function pathIds({ git, recordedBase, source, trustedHead }, path) {
  return {
    base: objectId(git, `${recordedBase}:${path}`),
    branch: objectId(git, `${trustedHead}:${path}`),
    resolved: objectId(git, `${source}:${path}`),
  };
}

export function unbasedConflicts(conflicts, decisionByPath, bases) {
  const stated = statedBases(bases);
  return conflicts.filter((conflict) => {
    const decision = decisionByPath.get(conflict.path);
    return !(decision && DECISIONS.has(decision.decision) && stated.has(decision.basis));
  });
}

// A declared generated path is rebuilt by its generator, so `regenerate` is the
// only decision it takes, and no other path may claim `regenerate`. Returns the
// decision's problem, or null.
export function decisionProblem(context, path, decision) {
  const generated = findGenerator(path, context.generators) !== null;
  if (generated !== (decision === "regenerate")) {
    return generated
      ? "a declared generated path must be regenerated"
      : "only a declared generated path can be regenerated";
  }
  if (generated || decisionVisible(decision, pathIds(context, path))) {
    return null;
  }
  return `decision ${decision} is not visible in the resolution`;
}

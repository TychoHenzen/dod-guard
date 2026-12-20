import { judgedCandidates, scannerCandidates, unchangedAtBase } from "./finding-ids.mjs";
import { requirePlan, slotsByLens } from "./plan-slots.mjs";
import { reviewSlots } from "./review-slots.mjs";
import { requireScannerQuestions } from "./scanner-plan.mjs";
import { parseDiffLines } from "./unified-diff.mjs";

// The build and the candidates command both regenerate ids from the saved
// inputs, so they share this one path and cannot disagree about an id.
function regenerate({ scan, diff, pbi, subIssues, plan, results }) {
  const { added: changedLines, removed: removedLines, deleted: deletedPaths, quiet: quietFiles } = parseDiffLines(diff);
  const slots = reviewSlots({ changedLines, deletedPaths, quietFiles, pbi, subIssues });
  requirePlan(plan, slots);
  const judged = judgedCandidates(results, slotsByLens(plan));
  const scanner = scannerCandidates(scan, changedLines);
  requireScannerQuestions(plan, scanner);
  // A file with no line to hang a thread on can still take a whole-file comment.
  const fileTargets = [...quietFiles.map(({ path }) => path), ...deletedPaths];
  return {
    changedLines,
    removedLines,
    fileTargets,
    slots,
    judged,
    scanner,
    unchanged: unchangedAtBase(scan, changedLines),
  };
}

export { regenerate };

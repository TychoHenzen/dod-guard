import { listConflicts, objectId, readHead, readMergeHead } from "./conflict-triage-checkout.mjs";
import { unbasedConflicts } from "./conflict-triage-decisions.mjs";
import { findGenerator } from "./conflict-triage-generators.mjs";
import { TriageStop } from "./conflict-triage-git.mjs";

function exactTargets({ conflicts, decisions, bases, generators, trustedHead, recordedBase }) {
  const byPath = new Map(decisions.map((decision) => [decision.path, decision]));
  const unbased = unbasedConflicts(conflicts, byPath, bases);
  if (unbased.length > 0 || byPath.size !== decisions.length || byPath.size !== conflicts.length) {
    throw new TriageStop("invalid_exact_judgement", "Supply exactly one based decision per recorded conflict.", {
      paths: unbased.map(({ path }) => path),
    });
  }
  return conflicts.flatMap(({ path }) => {
    const { decision } = byPath.get(path);
    const generated = findGenerator(path, generators) !== null;
    if (generated !== (decision === "regenerate")) {
      throw new TriageStop("invalid_exact_judgement", "Only declared generated paths may be regenerated.", { path });
    }
    if (decision === "take-branch") return [{ path, source: trustedHead }];
    if (decision === "take-base") return [{ path, source: recordedBase }];
    return [];
  });
}

// Whole-file choices use the immutable commit, not an agent's copy or the
// current index stage. Never overwrite a path that somebody already resolved.
export function applyExactDecisions(git, { trustedHead, recordedBase, conflicts, decisions, bases, generators = [] }) {
  if (readMergeHead(git) !== recordedBase || readHead(git) !== trustedHead) {
    throw new TriageStop("merge_not_owned", "Exact choices require the uncommitted merge on its trusted branch.");
  }
  const unmerged = new Set(listConflicts(git).map(({ path }) => path));
  const targets = exactTargets({ conflicts, decisions, bases, generators, trustedHead, recordedBase }).map(
    ({ path, source }) => ({ path, source, blob: objectId(git, `${source}:${path}`) }),
  );
  for (const { path, blob } of targets) {
    if (blob === null || (!unmerged.has(path) && objectId(git, `:${path}`) !== blob)) {
      throw new TriageStop(
        "exact_resolution_mismatch",
        "The chosen side is absent or the path was already resolved differently.",
        { path },
      );
    }
  }
  const applied = [];
  for (const { path, source, blob } of targets.filter(({ path }) => unmerged.has(path))) {
    git(["restore", "--source", source, "--staged", "--worktree", "--", `:(literal)${path}`]);
    if (objectId(git, `:${path}`) !== blob) {
      throw new TriageStop("exact_resolution_mismatch", "Git did not stage the exact blob from the chosen side.", {
        path,
      });
    }
    applied.push(path);
  }
  return { applied };
}

import { listConflicts, objectId, pendingPaths, readBlob } from "./conflict-triage-checkout.mjs";
import { decisionProblem, unbasedConflicts } from "./conflict-triage-decisions.mjs";
import { findGenerator } from "./conflict-triage-generators.mjs";
import { TriageStop } from "./conflict-triage-git.mjs";
import { resolutionSource } from "./conflict-triage-own-merge.mjs";
import { gitlinkProblems } from "./conflict-triage-submodules.mjs";

const CONFLICT_MARKER = /^(?:<{7}|>{7}|\|{7})(?: |$)|^={7}$/m;

function unstagedPaths(git, source) {
  return source === "" ? git(["diff", "--name-only", "-z"]).stdout.split("\0").filter(Boolean) : pendingPaths(git);
}

// The check is limited by path: paths outside the conflict set, and generated
// paths that regen-check owns, are not judged, because tracked bundles
// legitimately carry trailing whitespace. Inside a hand-resolved path the whole
// diff against the trusted head is checked, base-side lines included.
function whitespaceProblems(git, { conflicts, generators, source, trustedHead }) {
  const resolvedPaths = conflicts
    .filter((conflict) => findGenerator(conflict.path, generators) === null)
    .map((conflict) => conflict.path);
  if (resolvedPaths.length === 0) {
    return [];
  }
  const range = source === "" ? ["--cached"] : [trustedHead, "HEAD"];
  const check = git(["diff", "--check", ...range, "--", ...resolvedPaths], [0, 2]).stdout.trim();
  return check ? [{ path: null, problem: `git diff --check: ${check}` }] : [];
}

// A resolved path that still holds a conflict marker is not resolved.
function markerProblems({ git, source }, path) {
  const spec = `${source}:${path}`;
  if (objectId(git, spec) === null || !CONFLICT_MARKER.test(readBlob(git, spec))) {
    return [];
  }
  return [{ path, problem: "conflict markers remain" }];
}

function pathProblems(context, path, decision) {
  const problems = markerProblems(context, path);
  const problem = decisionProblem(context, path, decision);
  return problem === null ? problems : [...problems, { path, problem }];
}

export function verifyResolution(
  git,
  { trustedHead, recordedBase, conflicts, bases = [], decisions = [], generators = [], gitlinks = {} },
) {
  const source = resolutionSource(git, trustedHead, recordedBase);
  const decisionByPath = new Map(decisions.map((decision) => [decision.path, decision]));
  const unbased = unbasedConflicts(conflicts, decisionByPath, bases);
  if (unbased.length > 0) {
    throw new TriageStop("decision_without_basis", "Every conflicted path needs a judged decision with a basis.", {
      decisionNeeded: "Judge each listed path, citing a basis the bases list states, or decide it by hand.",
      paths: unbased.map((conflict) => conflict.path),
    });
  }
  const context = { conflicts, generators, git, recordedBase, source, trustedHead };
  const problems = [
    ...listConflicts(git).map((conflict) => ({ path: conflict.path, problem: "still unmerged" })),
    ...unstagedPaths(git, source).map((path) => ({ path, problem: "change is not in the resolution" })),
    ...whitespaceProblems(git, context),
    // After commit the index equals HEAD unless something is pending, which
    // the check above reports, so the index stands for both sources.
    ...gitlinkProblems(git, gitlinks),
    ...conflicts.flatMap(({ path }) => pathProblems(context, path, decisionByPath.get(path).decision)),
  ];
  return { ok: problems.length === 0, problems };
}

// The classification rules behind resume-state.mjs. Every function is pure: the subjects of the branch's commits and
// the post-push proof reach classify only through the readers its caller hands it, which it calls only when a replaced
// plan or a handoff that names the tip needs them.
import { taskOf } from "../../../lib/step-plan-comments.mjs";
import { handoffState } from "./resume-state-handoff.mjs";
import { replacedWork } from "./resume-state-replaced.mjs";

function supersededDesign(input) {
  if (input.ahead === 0) {
    return;
  }
  const work = replacedWork(input);
  if (work === undefined) {
    return;
  }
  const { plan, subject } = work;
  const replaced = `step plan comment ${plan.id} for ${taskOf(plan)} replaced an earlier plan`;
  const held = `the branch holds that task's commit "${subject}"`;
  return { state: "superseded", reason: `${replaced} after the branch tip ${input.tip}, and ${held}` };
}

const RESUMABLE = {
  state: "resumable",
  reason: "no handoff names the tip, and no step plan replaced after it replaces work the branch holds",
};

// `branchSubjects` returns the subjects of the commits that hold the branch's work, as resume-state-git.mjs reads them,
// and `proveHandoff` the post-push proof of a handoff's text at the tip. A handoff that names the tip is checked first,
// live or stale, so a branch whose handoff names its tip is never restarted.
function classify(input) {
  return handoffState(input) ?? supersededDesign(input) ?? RESUMABLE;
}

// The tip that holds the newest work, as {tip, tipDate, ahead}. `origin` is read from origin/<branch>. `local` is read
// from the local branch, with `unpushed` (commits only on the local branch) and `behind` (commits only on origin); it
// is undefined when the caller has no local branch. Unpushed local commits are work too, so a local branch ahead of
// its origin is the tip to classify.
// ASSUMPTION: a local branch at or behind its origin holds no newer work, so the origin tip stands; the switch step
// fetches the rest.
function pickTip(origin, local) {
  if (local === undefined || local.unpushed === 0) {
    return origin;
  }
  // ASSUMPTION: a diverged branch has no single tip that holds all the work, so it is a failure to report, not a
  // state to guess.
  if (local.behind > 0) {
    throw new Error(
      `the local branch and its origin have diverged (${local.unpushed} unpushed, ${local.behind} not pulled)`,
    );
  }
  return { tip: local.tip, tipDate: local.tipDate, ahead: local.ahead };
}

export { classify, pickTip };

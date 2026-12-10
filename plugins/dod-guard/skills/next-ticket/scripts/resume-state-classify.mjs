// The classification rules behind resume-state.mjs. Every function is pure: the subjects of the branch's commits reach
// classify only through the reader its caller hands it, which it calls only when a replaced plan needs them.
import { readHandoffMatrix } from "../../../lib/handoff-matrix.mjs";
import { firstLine, isBy, latest, taskOf } from "../../../lib/step-plan-comments.mjs";
import { isTipPrefix, replacedWork } from "./resume-state-replaced.mjs";

const HANDOFF_HEADING = "## Implementation handoff";

function namesTip(handoff, tip) {
  const head = readHandoffMatrix(handoff.body).headSha;
  return typeof head === "string" && isTipPrefix(head, tip);
}

function liveHandoff({ comments, login, tip }) {
  const own = comments.filter((comment) => firstLine(comment) === HANDOFF_HEADING && isBy(comment, login));
  const handoff = latest(own);
  if (handoff === undefined || !namesTip(handoff, tip)) {
    return;
  }
  return { state: "live-handoff", reason: `handoff comment ${handoff.id} names the branch tip ${tip}` };
}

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

// `branchSubjects` returns the subjects of the commits that hold the branch's work, as resume-state-git.mjs reads them.
function classify(input) {
  return liveHandoff(input) ?? supersededDesign(input) ?? RESUMABLE;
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

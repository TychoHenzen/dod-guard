// The classification rules behind resume-state.mjs. Every function is pure.
import { readHandoffMatrix } from "../../../lib/handoff-matrix.mjs";
import { acceptedPlans, firstLine, isBy, latest, postedAt, taskOf } from "../../../lib/step-plan-comments.mjs";

const HANDOFF_HEADING = "## Implementation handoff";
const MIN_SHA_LENGTH = 7;

function namesTip(handoff, tip) {
  const head = readHandoffMatrix(handoff.body).headSha;
  const sha = typeof head === "string" ? head.toLowerCase() : "";
  return sha.length >= MIN_SHA_LENGTH && tip.toLowerCase().startsWith(sha);
}

// A task whose plan was posted more than once and whose newest plan postdates the tip: the plan was replaced after
// the work. A first plan for a task (the step-plan-missing flow) is never a replacement.
function replacedPlan(comments, login, tipTime) {
  const byTask = Map.groupBy(acceptedPlans(comments, login), taskOf);
  const newest = [...byTask.values()].filter((plans) => plans.length > 1).map(latest);
  return latest(newest.filter((plan) => postedAt(plan) > tipTime));
}

function liveHandoff({ comments, login, tip }) {
  const own = comments.filter((comment) => firstLine(comment) === HANDOFF_HEADING && isBy(comment, login));
  const handoff = latest(own);
  if (handoff === undefined || !namesTip(handoff, tip)) {
    return;
  }
  return { state: "live-handoff", reason: `handoff comment ${handoff.id} names the branch tip ${tip}` };
}

function supersededDesign({ comments, login, tip, tipDate, ahead }) {
  const plan = ahead > 0 ? replacedPlan(comments, login, Date.parse(tipDate)) : undefined;
  if (plan === undefined) {
    return;
  }
  const replaced = `step plan comment ${plan.id} for ${taskOf(plan)} replaced an earlier plan`;
  return { state: "superseded", reason: `${replaced} after the branch tip ${tip}` };
}

const RESUMABLE = { state: "resumable", reason: "no handoff names the tip and no step plan was replaced after it" };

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

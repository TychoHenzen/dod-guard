// The classification rules behind resume-state.mjs. Every function is pure: the files the branch changed reach
// classify only through the reader its caller hands it, which it calls only when a replaced plan needs them.
import { readHandoffMatrix } from "../../../lib/handoff-matrix.mjs";
import {
  acceptedPlans,
  firstLine,
  headedBody,
  isBy,
  latest,
  postedAt,
  taskOf,
} from "../../../lib/step-plan-comments.mjs";
import { parseStepPlans } from "../../../lib/step-plan-parse.mjs";

const HANDOFF_HEADING = "## Implementation handoff";
const MIN_SHA_LENGTH = 7;
const LINE_BREAK = /\r?\n/u;
const BASE_LINE = /^\s*Base:(.*)$/u;
const SHA_WORD = /\b[0-9a-f]{7,40}\b/giu;

function isTipPrefix(sha, tip) {
  return sha.length >= MIN_SHA_LENGTH && tip.toLowerCase().startsWith(sha.toLowerCase());
}

function namesTip(handoff, tip) {
  const head = readHandoffMatrix(handoff.body).headSha;
  return typeof head === "string" && isTipPrefix(head, tip);
}

// A plan's Base line names the commit its edits start from, so a plan whose Base line names the tip keeps the
// branch's commits and adds to them. Another commit there, or the tip named only in other text, is no such promise.
// ASSUMPTION: no plan writes a Base line inside a fenced block, so the lines are read without tracking fences.
function buildsOnTip(plan, tip) {
  const bases = headedBody(plan)
    .split(LINE_BREAK)
    .map((line) => BASE_LINE.exec(line)?.[1] ?? "");
  return bases.some((text) => (text.match(SHA_WORD) ?? []).some((sha) => isTipPrefix(sha, tip)));
}

// The first file, in the order the branch changed them, that any version of the task's plan names on a File line.
// A task's work lands in the files its plans name, so a branch that changed none of them holds none of its work.
function heldFile(plans, changed) {
  const named = new Set(plans.flatMap((plan) => parseStepPlans(headedBody(plan))[0]?.files ?? []));
  return changed.find((file) => named.has(file));
}

// Each task whose plan was posted more than once, whose newest plan postdates the tip, and whose newest plan does not
// build on the tip. A first plan for a task (the step-plan-missing flow) is never a replacement.
function replacedAfterTip(comments, { login, tip, tipTime }) {
  const byTask = Map.groupBy(acceptedPlans(comments, login), taskOf);
  return [...byTask.values()]
    .filter((plans) => plans.length > 1)
    .map((plans) => ({ plans, newest: latest(plans) }))
    .filter(({ newest }) => postedAt(newest) > tipTime && !buildsOnTip(newest, tip));
}

// The newest replaced plan for a task whose work the branch holds, with the changed file that shows it.
function replacedWork({ comments, login, tip, tipDate, changedFiles }) {
  const replaced = replacedAfterTip(comments, { login, tip, tipTime: Date.parse(tipDate) });
  if (replaced.length === 0) {
    return;
  }
  const changed = changedFiles();
  return replaced
    .map(({ plans, newest }) => ({ plan: newest, file: heldFile(plans, changed) }))
    .filter(({ file }) => file !== undefined)
    .toSorted((a, b) => postedAt(b.plan) - postedAt(a.plan))[0];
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
  const { plan, file } = work;
  const replaced = `step plan comment ${plan.id} for ${taskOf(plan)} replaced an earlier plan`;
  const held = `the branch changed ${file}, which that task's plans name`;
  return { state: "superseded", reason: `${replaced} after the branch tip ${input.tip}, and ${held}` };
}

const RESUMABLE = {
  state: "resumable",
  reason: "no handoff names the tip, and no step plan replaced after it replaces work the branch holds",
};

// `changedFiles` returns the paths the branch changed since it left the default branch.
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

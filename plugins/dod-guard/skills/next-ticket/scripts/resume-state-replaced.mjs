// Whether a step plan replaced after the branch tip replaces work the branch holds, which is what makes
// resume-state.mjs call a branch superseded. Pure: the subjects of the branch's commits come from the reader the caller
// hands in, called only once a replaced plan needs them.
import { headedBody } from "../../../lib/comment-rules.mjs";
import { acceptedPlans, latest, postedAt, taskOf } from "../../../lib/step-plan-comments.mjs";
import { parseStepPlans } from "../../../lib/step-plan-parse.mjs";

const MIN_SHA_LENGTH = 7;
const LINE_BREAK = /\r?\n/u;
const BASE_LINE = /^\s*Base:(.*)$/u;
const SHA_WORD = /\b[0-9a-f]{7,40}\b/giu;

function isTipPrefix(sha, tip) {
  return sha.length >= MIN_SHA_LENGTH && tip.toLowerCase().startsWith(sha.toLowerCase());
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

// The newest branch commit subject that any version of the task's plan names on its Commit line. next-ticket commits
// each task under that line, so a branch with no such commit holds none of the task's work, even where another task's
// commit changed a file this task's plans name.
// ASSUMPTION: a plan with no Commit line names no commit of its task; the refinement proof refuses such a plan.
function heldCommit(plans, subjects) {
  const named = new Set(plans.map((plan) => parseStepPlans(headedBody(plan))[0]?.commit ?? ""));
  named.delete("");
  return subjects.find((subject) => named.has(subject));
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

// The newest replaced plan for a task whose work the branch holds, as {plan, subject} with the subject of the commit
// that shows it, or undefined when no replaced plan replaces the branch's work.
function replacedWork({ comments, login, tip, tipDate, branchSubjects }) {
  const replaced = replacedAfterTip(comments, { login, tip, tipTime: Date.parse(tipDate) });
  if (replaced.length === 0) {
    return;
  }
  const subjects = branchSubjects();
  return replaced
    .map(({ plans, newest }) => ({ plan: newest, subject: heldCommit(plans, subjects) }))
    .filter(({ subject }) => subject !== undefined)
    .toSorted((a, b) => postedAt(b.plan) - postedAt(a.plan))[0];
}

export { isTipPrefix, replacedWork };

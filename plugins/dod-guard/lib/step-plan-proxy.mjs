import { capOf } from "./github-text.mjs";

// A path as a File line must spell it: in double quotes when it holds a space, so the report shows what to write.
function spelled(file) {
  if (file.includes(" ")) {
    return `"${file}"`;
  }
  return file;
}

// Reports every proxy hit that the plan's File lines do not name. A hit outside the File lines is code the
// planned edit can affect and the plan forgot. The plans come from step-plan-parse.mjs with the caller's
// search result on each proxy; this module is pure.
function proxyProblems(plan, proxy) {
  const { searched, hits, problems = [] } = proxy.result;
  const where = `step plan ${plan.task} proxy check "${proxy.pattern}" in ${spelled(proxy.scope)}`;
  const unsearched = problems.map((problem) => `${where}: ${problem}`);
  if (searched === 0 && problems.length === 0) {
    return [`${where} searched no file`];
  }
  const outside = hits.filter((hit) => !plan.files.includes(hit));
  return [...unsearched, ...outside.map((hit) => `${where} hits ${spelled(hit)}, which no File line names`)];
}

// What a plan's start-time check reports. The format rules (size, Commit line) stay
// with the refinement proof. plan.lost holds File lines a commit removed or moved
// off the default branch after the plan was posted.
const LOST = "which a commit after the plan removed or moved off the default branch";

function driftProblems(plan) {
  const lost = (plan.lost ?? []).map((file) => `step plan ${plan.task} names ${file}, ${LOST}`);
  return [...lost, ...plan.proxies.flatMap((proxy) => proxyProblems(plan, proxy))];
}

function driftRemainder(plans) {
  return plans.flatMap(driftProblems);
}

// The plan is already posted when the proof runs, so the fix is a new, shorter
// comment; the reader in next-ticket never checks size, so an older long plan
// still runs.
function sizeProblems(plan) {
  const cap = capOf("stepPlan");
  if (plan.size <= cap) {
    return [];
  }
  return [
    `step plan ${plan.task} is ${plan.size} characters, over the ${cap}-character cap for stepPlan; ` +
      "post a shorter plan that gives code only as a signature, an assertion, or a short change",
  ];
}

const TRAILING_SLASHES = /\/+$/u;

// git mv takes a folder as `old/`, and no File line is spelled that way.
function isNamed(plan, file) {
  const path = file.replace(TRAILING_SLASHES, "");
  return plan.files.some((named) => named === path || named.startsWith(`${path}/`));
}

// git mv puts a file inside an existing folder. A File line equal to the old path marks a file move, and one
// under the destination shows that it is a folder, so the new path is the file inside it.
function newPathOf(plan, { from, to }) {
  const intoFolder = plan.files.includes(from) && plan.files.some((named) => named.startsWith(`${to}/`));
  if (intoFolder) {
    return `${to}/${from.split("/").at(-1)}`;
  }
  return to;
}

// The build refuses every changed path no File line names, and a rename changes both sides.
function moveProblems(plan) {
  return plan.moves.flatMap((move) => {
    const { from, to } = move;
    return [from, newPathOf(plan, move)]
      .filter((file) => !isNamed(plan, file))
      .map(
        (file) =>
          `step plan ${plan.task} moves ${spelled(from)} to ${spelled(to)} with git mv, but no File line names ${spelled(file)}`,
      );
  });
}

function planProblems(plan) {
  const problems = [...plan.errors, ...sizeProblems(plan)];
  if (plan.files.length === 0) {
    problems.push(`step plan ${plan.task} has no File line`);
  }
  if (plan.commit === "") {
    problems.push(`step plan ${plan.task} has no 'Commit: <subject>' line`);
  }
  return [...problems, ...moveProblems(plan), ...plan.proxies.flatMap((proxy) => proxyProblems(plan, proxy))];
}

function duplicateMessage(task) {
  return `step plan ${task} appears more than once; keep only its newest accepted comment`;
}

function duplicateProblems(plans) {
  const tasks = plans.map((plan) => plan.task);
  const repeated = new Set(tasks.filter((task, index) => tasks.indexOf(task) !== index));
  return [...repeated].map(duplicateMessage);
}

// Each proxy must carry result { searched, hits } from the caller's search.
function proxyRemainder(plans) {
  return [...duplicateProblems(plans), ...plans.flatMap(planProblems)];
}

export { driftRemainder, proxyRemainder };

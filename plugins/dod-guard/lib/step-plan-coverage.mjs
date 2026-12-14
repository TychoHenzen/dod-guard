// What the refinement proof reports about a whole plans file against the issue's task list: a heading that
// is not read as a step plan heading, and a task that has no plan. Each plan's own rules (File and Commit
// lines, proxy checks, size) stay with step-plan-proxy.mjs. The plans come from step-plan-parse.mjs; this
// module is pure.

// A PBI with no task list has one task (standards/project-workflow.md).
const SINGLE_TASK = "task-1";

function unreadableProblem(line) {
  return `"${line}" is not read as a step plan heading; write '## Step plan: <task-id>' with nothing after the id`;
}

function missingProblem(task) {
  return `task ${task} has no step plan: the plans file holds no '## Step plan: ${task}' heading`;
}

// The trimmed id of a task-list entry, or "" for an entry with no usable id.
function trimmedId(entry) {
  const id = entry?.id;
  if (typeof id !== "string") {
    return "";
  }
  return id.trim();
}

// The ids of the task-list record, each trimmed and judged once. The convergence proof trims an id the same way
// (convergence-core.mjs normalizedIdentifier) and reports an entry with no usable id and a repeated id itself, so
// this check leaves both to it. lib/ does not import from skills/, so the trim is written out here.
function listedIds(tasks) {
  if (!Array.isArray(tasks) || tasks.length === 0) {
    return [SINGLE_TASK];
  }
  return [...new Set(tasks.map(trimmedId).filter((id) => id !== ""))];
}

// tasks is the parsed task-list record, and planSet is { plans, unreadable } from readStepPlans.
// A plan for a task the list does not name is not judged here.
function planCoverageRemainder(tasks, { plans, unreadable }) {
  const planned = new Set(plans.map((plan) => plan.task));
  const missing = listedIds(tasks).filter((task) => !planned.has(task));
  return [...unreadable.map(unreadableProblem), ...missing.map(missingProblem)];
}

export { planCoverageRemainder };

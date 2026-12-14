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

// The ids of the task-list record. An entry with no usable id is left to the convergence proof, which reports it.
function listedIds(tasks) {
  if (!Array.isArray(tasks) || tasks.length === 0) {
    return [SINGLE_TASK];
  }
  return tasks.map((entry) => entry?.id).filter((id) => typeof id === "string" && id !== "");
}

// tasks is the parsed task-list record, and planSet is { plans, unreadable } from readStepPlans.
// A plan for a task the list does not name is not judged here.
function planCoverageRemainder(tasks, { plans, unreadable }) {
  const planned = new Set(plans.map((plan) => plan.task));
  const missing = listedIds(tasks).filter((task) => !planned.has(task));
  return [...unreadable.map(unreadableProblem), ...missing.map(missingProblem)];
}

export { planCoverageRemainder };

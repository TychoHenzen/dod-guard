// Reads the File, Proxy check and Commit lines of step plan comments into plain records. A proxy check
// searches for code the planned edit can affect; the search and the report belong to other modules, so
// this one is pure. It also records a shell command that commits, stages or pushes, because the worker
// that runs a plan never commits: the thread that dispatched it commits under the Commit line. It records
// the paths a git mv moves too, because the build counts both sides of a rename as changed.
import { readLine } from "./step-plan-lines.mjs";
import { shellOfTag } from "./step-plan-shell-dialects.mjs";

const PLAN_HEADING = /^## Step plan: (\S+)\s*$/u;
// What every plan heading starts with, so a line that starts this way and fails PLAN_HEADING is reported.
const HEADING_START = /^## Step plan:/u;
const FENCE = /^\s*```\s*([\w+-]*)/u;
const LINE_BREAK = /\r?\n/u;

// A fence line opens a block, or closes the one that is open.
function toggleFence(parse, tag) {
  if (parse.fence !== null) {
    parse.fence = null;
    return;
  }
  const dialect = shellOfTag(tag);
  parse.fence = { shell: dialect !== undefined, dialect, git: {} };
}

// The task id of a step plan heading line, or "" for any other line. This is the one grammar of that heading.
function headingTask(line) {
  return PLAN_HEADING.exec(line)?.[1] ?? "";
}

// A line that opens like a plan heading but that headingTask does not read, such as one with words after the id.
function isUnreadableHeading(line) {
  return HEADING_START.test(line) && headingTask(line) === "";
}

// Starts the plan that a heading line opens and returns true, or returns false for any other line. An unreadable
// heading closes the plan above it without opening one, so its lines are no plan's and the plan above keeps its own.
function openPlan(parse, line) {
  const task = headingTask(line);
  if (task !== "") {
    parse.current = { task, files: [], proxies: [], moves: [], commit: "", errors: [], size: line.length };
    parse.plans.push(parse.current);
    return true;
  }
  if (!isUnreadableHeading(line)) {
    return false;
  }
  parse.current = null;
  parse.unreadable.push(line.trim());
  return true;
}

// `size` counts the plan's characters from its heading on, one per line break,
// so the refinement proof can hold a posted plan to its cap.
function readInto(parse, line) {
  if (openPlan(parse, line)) {
    parse.fence = null;
    return;
  }
  const plan = parse.current;
  if (plan === null) {
    return;
  }
  plan.size += line.length + 1;
  const fence = FENCE.exec(line);
  if (fence) {
    toggleFence(parse, fence[1].toLowerCase());
    return;
  }
  readLine(plan, line, parse.fence);
}

// { plans, unreadable }: one plan per `## Step plan: <task-id>` heading, in text order, and each line that
// starts like such a heading but is not one, as written.
function readStepPlans(text) {
  const parse = { plans: [], unreadable: [], current: null, fence: null };
  for (const line of String(text).split(LINE_BREAK)) {
    readInto(parse, line);
  }
  return { plans: parse.plans, unreadable: parse.unreadable };
}

function parseStepPlans(text) {
  return readStepPlans(text).plans;
}

export { headingTask, parseStepPlans, readStepPlans };

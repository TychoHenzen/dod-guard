// Reads the File, Proxy check and Commit lines of step plan comments into plain records. A proxy check
// searches for code the planned edit can affect; the search and the report belong to other modules, so
// this one is pure. It also records a shell command that commits, stages or pushes, because the worker
// that runs a plan never commits: the thread that dispatched it commits under the Commit line. It records
// the paths a git mv moves too, because the build counts both sides of a rename as changed.
import { movesOf } from "./step-plan-moves.mjs";
import { normalize, readRecord } from "./step-plan-records.mjs";

const PLAN_HEADING = /^## Step plan: (\S+)\s*$/u;
// What every plan heading starts with, so a line that starts this way and fails PLAN_HEADING is reported.
const HEADING_START = /^## Step plan:/u;
const COMMIT_LINE = /^\s*Commit:\s*(.*?)\s*$/u;
const FENCE = /^\s*```\s*([\w+-]*)/u;
// An untagged fence counts as shell: plans often leave the tag off their validation commands.
const SHELL_TAGS = new Set(["", "bash", "sh", "shell", "zsh", "console", "powershell", "pwsh", "ps1", "cmd", "bat"]);
// git in command position: at the line start, after a prompt, or after a separator such as && or |.
// Text that only names git, such as an echo argument or an assertion, is not a run.
const GIT_WRITE = /(?:^|&&|\|\||[;|(])\s*(?:\$\s+)?git(?:\s+-C\s+\S+)*\s+(add|commit|push)\b/u;
const LINE_BREAK = /\r?\n/u;

// An empty Commit line leaves commit "", which the proof reports as a missing one.
function setCommit(plan, message) {
  if (message === "") return;
  if (plan.commit !== "") {
    plan.errors.push(`step plan ${plan.task} has more than one Commit line`);
    return;
  }
  plan.commit = message;
}

function readFencedCommand(plan, line, fence) {
  const write = GIT_WRITE.exec(line);
  if (write) {
    plan.errors.push(
      `step plan ${plan.task} runs git ${write[1]}; the worker never commits, so drop the step ` +
        `and put the message on the plan's Commit line: ${line.trim()}`,
    );
  }
  plan.moves.push(...movesOf(line, fence).map(({ from, to }) => ({ from: normalize(from), to: normalize(to) })));
}

// fence is null outside a fenced block, else the line's block: { shell } and what movesOf carries down it.
function readLine(plan, line, fence) {
  if (readRecord(plan, line)) {
    return;
  }
  const commit = fence === null ? COMMIT_LINE.exec(line) : null;
  if (commit) {
    setCommit(plan, commit[1]);
    return;
  }
  if (fence?.shell) {
    readFencedCommand(plan, line, fence);
  }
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
    parse.fence = parse.fence === null ? { shell: SHELL_TAGS.has(fence[1].toLowerCase()) } : null;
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

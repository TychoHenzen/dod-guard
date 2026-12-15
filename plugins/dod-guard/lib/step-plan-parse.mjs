// Reads the File, Proxy check and Commit lines of step plan comments into plain records. A proxy check
// searches for code the planned edit can affect; the search and the report belong to other modules, so
// this one is pure. It also records a shell command that commits, stages or pushes, because the worker
// that runs a plan never commits: the thread that dispatched it commits under the Commit line. It records
// the paths a git mv moves too, because the build counts both sides of a rename as changed.
import { gitWriteOf } from "./step-plan-git-write.mjs";
import { movesOf } from "./step-plan-moves.mjs";

const PLAN_HEADING = /^## Step plan: (\S+)\s*$/u;
// What every plan heading starts with, so a line that starts this way and fails PLAN_HEADING is reported.
const HEADING_START = /^## Step plan:/u;
const FILE_LINE = /^\s*File:\s*(\S+)/u;
const PROXY_LINE = /^\s*Proxy check:\s*(.+?)\s+in\s+(\S+)\s*$/u;
const PROXY_PREFIX = /^\s*Proxy check:/u;
// A File or Proxy check line behind a list bullet or number is not read as one, so it is reported.
const BULLETED_RECORD = /^\s*(?:[-*+]|\d+[.)])\s+(?:File|Proxy check):/u;
const COMMIT_LINE = /^\s*Commit:\s*(.*?)\s*$/u;
const FENCE = /^\s*```\s*([\w+-]*)/u;
// The shell that each fence tag names, which decides what starts a comment or a string in the block. An untagged
// fence counts as shell, and as bash: plans often leave the tag off their validation commands.
const SHELL_OF_TAG = new Map([
  ...["", "bash", "sh", "shell", "zsh", "console"].map((tag) => [tag, "posix"]),
  ...["powershell", "pwsh", "ps1"].map((tag) => [tag, "powershell"]),
  ...["cmd", "bat"].map((tag) => [tag, "cmd"]),
]);
const LINE_BREAK = /\r?\n/u;
const LEADING_DOT_SLASH = /^\.\//u;

function normalize(file) {
  return file.replaceAll("\\", "/").replace(LEADING_DOT_SLASH, "");
}

function isValidRegex(pattern) {
  try {
    return new RegExp(pattern, "mu") instanceof RegExp;
  } catch {
    return false;
  }
}

function addProxy(plan, match) {
  const [, pattern, scope] = match;
  if (!isValidRegex(pattern)) {
    plan.errors.push(`step plan ${plan.task} proxy check pattern is not a valid regular expression: ${pattern}`);
    return;
  }
  plan.proxies.push({ pattern, scope: normalize(scope) });
}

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
  const write = gitWriteOf(line, fence);
  if (write) {
    plan.errors.push(
      `step plan ${plan.task} runs git ${write}; the worker never commits, so drop the step ` +
        `and put the message on the plan's Commit line: ${line.trim()}`,
    );
  }
  plan.moves.push(...movesOf(line, fence).map(({ from, to }) => ({ from: normalize(from), to: normalize(to) })));
}

// The reason a line that looks like a plan record cannot be read, or "" for any other line.
function malformedLine(line) {
  if (PROXY_PREFIX.test(line)) return "a malformed proxy check line";
  if (BULLETED_RECORD.test(line)) return "a bulleted File or Proxy check line; write it with no bullet or number";
  return "";
}

// fence is null outside a fenced block, else the line's block: { shell, dialect, git } and what movesOf carries
// down it. git is the state of the git write reader, which splits the block's lines with the shell its tag names.
function readLine(plan, line, fence) {
  const file = FILE_LINE.exec(line);
  if (file) {
    plan.files.push(normalize(file[1]));
    return;
  }
  const proxy = PROXY_LINE.exec(line);
  if (proxy) {
    addProxy(plan, proxy);
    return;
  }
  const malformed = malformedLine(line);
  if (malformed) {
    plan.errors.push(`step plan ${plan.task} has ${malformed}: ${line.trim()}`);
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

// A fence line opens a block, or closes the one that is open.
function toggleFence(parse, tag) {
  if (parse.fence !== null) {
    parse.fence = null;
    return;
  }
  parse.fence = { shell: SHELL_OF_TAG.has(tag), dialect: SHELL_OF_TAG.get(tag), git: {} };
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

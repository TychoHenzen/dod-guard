// Reads the File, Proxy check and Commit lines of step plan comments into plain records. A proxy check
// searches for code the planned edit can affect; the search and the report belong to other modules, so
// this one is pure. It also records a shell command that commits, stages or pushes, because the worker
// that runs a plan never commits: the thread that dispatched it commits under the Commit line. It records
// the paths a git mv moves too, because the build counts both sides of a rename as changed.
import { readFileLine } from "./step-plan-file-line.mjs";
import { movesOf } from "./step-plan-moves.mjs";

const PLAN_HEADING = /^## Step plan: (\S+)\s*$/u;
// What every plan heading starts with, so a line that starts this way and fails PLAN_HEADING is reported.
const HEADING_START = /^## Step plan:/u;
// The scope is one word, or text in double quotes or backticks when its path holds a space, as in a File line.
const PROXY_LINE =
  /^\s*Proxy check:\s*(?<pattern>.+?)\s+in\s+(?:"(?<double>[^"]+)"|`(?<tick>[^`]+)`|(?<plain>\S+))\s*$/u;
const PROXY_PREFIX = /^\s*Proxy check:/u;
// A File or Proxy check line behind a list bullet or number is not read as one, so it is reported.
const BULLETED_RECORD = /^\s*(?:[-*+]|\d+[.)])\s+(?:File|Proxy check):/u;
const COMMIT_LINE = /^\s*Commit:\s*(.*?)\s*$/u;
const FENCE = /^\s*```\s*([\w+-]*)/u;
// An untagged fence counts as shell: plans often leave the tag off their validation commands.
const SHELL_TAGS = new Set(["", "bash", "sh", "shell", "zsh", "console", "powershell", "pwsh", "ps1", "cmd", "bat"]);
// git in command position: at the line start, after a prompt, or after a separator such as && or |.
// Text that only names git, such as an echo argument or an assertion, is not a run.
const GIT_WRITE = /(?:^|&&|\|\||[;|(])\s*(?:\$\s+)?git(?:\s+-C\s+\S+)*\s+(add|commit|push)\b/u;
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

function addProxy(plan, { pattern, double, tick, plain }) {
  if (!isValidRegex(pattern)) {
    plan.errors.push(`step plan ${plan.task} proxy check pattern is not a valid regular expression: ${pattern}`);
    return;
  }
  plan.proxies.push({ pattern, scope: normalize(double ?? tick ?? plain) });
}

// A File line names its path, and one that cannot be read as written is reported with the line. The first word of
// an unquoted path stays named even then, because a plan posted before this grammar named that file and the
// start-time check of next-ticket must still find it. Only the refinement proof reads plan.errors.
function addFile(plan, line, { file, problem }) {
  if (file !== "") {
    plan.files.push(normalize(file));
  }
  if (problem !== "") {
    plan.errors.push(`step plan ${plan.task} has a File line ${problem}: ${line.trim()}`);
  }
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
  const write = GIT_WRITE.exec(line);
  if (write) {
    plan.errors.push(
      `step plan ${plan.task} runs git ${write[1]}; the worker never commits, so drop the step ` +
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

// Reads a File or Proxy check line into the plan, or reports one that cannot be read. Returns false for any other line.
function readRecord(plan, line) {
  const file = readFileLine(line);
  if (file) {
    addFile(plan, line, file);
    return true;
  }
  const proxy = PROXY_LINE.exec(line);
  if (proxy) {
    addProxy(plan, proxy.groups);
    return true;
  }
  const malformed = malformedLine(line);
  if (malformed) {
    plan.errors.push(`step plan ${plan.task} has ${malformed}: ${line.trim()}`);
    return true;
  }
  return false;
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

// What one line of a step plan means: a File line, a Proxy check line, a Commit line, or a command of a fenced
// shell block. The plan that the line belongs to is parse's to find; this module only reads the line into it.
import { gitWriteOf } from "./step-plan-git-write.mjs";
import { movesOf } from "./step-plan-moves.mjs";

const FILE_LINE = /^\s*File:\s*(\S+)/u;
const PROXY_LINE = /^\s*Proxy check:\s*(.+?)\s+in\s+(\S+)\s*$/u;
const PROXY_PREFIX = /^\s*Proxy check:/u;
// A File or Proxy check line behind a list bullet or number is not read as one, so it is reported.
const BULLETED_RECORD = /^\s*(?:[-*+]|\d+[.)])\s+(?:File|Proxy check):/u;
const COMMIT_LINE = /^\s*Commit:\s*(.*?)\s*$/u;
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
  if (message === "") {
    return;
  }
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
  if (PROXY_PREFIX.test(line)) {
    return "a malformed proxy check line";
  }
  if (BULLETED_RECORD.test(line)) {
    return "a bulleted File or Proxy check line; write it with no bullet or number";
  }
  return "";
}

// Reads a File line, a Proxy check line or a malformed one into the plan and returns true, or returns false for
// any other line.
function readRecord(plan, line) {
  const file = FILE_LINE.exec(line);
  if (file) {
    plan.files.push(normalize(file[1]));
    return true;
  }
  const proxy = PROXY_LINE.exec(line);
  if (proxy) {
    addProxy(plan, proxy);
    return true;
  }
  const malformed = malformedLine(line);
  if (malformed) {
    plan.errors.push(`step plan ${plan.task} has ${malformed}: ${line.trim()}`);
  }
  return malformed !== "";
}

// fence is null outside a fenced block, else the line's block: { shell, dialect, git } and what movesOf carries
// down it. git is the state of the git write reader, which splits the block's lines with the shell its tag names.
function readLine(plan, line, fence) {
  if (readRecord(plan, line)) {
    return;
  }
  if (fence === null) {
    const commit = COMMIT_LINE.exec(line);
    if (commit) {
      setCommit(plan, commit[1]);
    }
    return;
  }
  if (fence.shell) {
    readFencedCommand(plan, line, fence);
  }
}

export { readLine };

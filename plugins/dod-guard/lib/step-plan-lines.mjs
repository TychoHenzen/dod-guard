// What one line of a step plan means: a File, Proxy check or Commit line, or a command of a fenced shell block.
// The plan the line belongs to is the parser's to find; this module only reads the line into it.
import { gitWriteOf } from "./step-plan-git-write.mjs";
import { movesOf } from "./step-plan-moves.mjs";

const FILE_LINE = /^\s*File:\s*(\S+)/u;
const PROXY_LINE = /^\s*Proxy check:\s*(.+?)\s+in\s+(\S+)\s*$/u;
// A line that starts like a Proxy check line but fails PROXY_LINE, and a File or Proxy check line behind a list
// bullet or number, are not read as records, so they are reported.
const MALFORMED = [
  [/^\s*Proxy check:/u, "a malformed proxy check line"],
  [
    /^\s*(?:[-*+]|\d+[.)])\s+(?:File|Proxy check):/u,
    "a bulleted File or Proxy check line; write it with no bullet or number",
  ],
];
const REFUSAL = "the worker never commits, so drop the step and put the message on the plan's Commit line";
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
    plan.errors.push(`step plan ${plan.task} runs git ${write}; ${REFUSAL}: ${line.trim()}`);
  }
  plan.moves.push(...movesOf(line, fence).map(({ from, to }) => ({ from: normalize(from), to: normalize(to) })));
}

// The reason a line that looks like a plan record cannot be read, or "" for any other line.
function malformedLine(line) {
  return MALFORMED.find(([pattern]) => pattern.test(line))?.[1] ?? "";
}

// Reads a File, Proxy check or malformed record line into the plan and returns true, else returns false.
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

// Reads the File and Proxy check lines of a step plan into the plan's record, and reports a line that looks
// like one but cannot be read. step-plan-parse.mjs hands each line here before it looks for a Commit line or a
// command. Pure: it changes only the plan record it is given.
import { readFileLine } from "./step-plan-file-line.mjs";

// The scope is one word, or text in double quotes or backticks when its path holds a space, as in a File line.
const PROXY_LINE =
  /^\s*Proxy check:\s*(?<pattern>.+?)\s+in\s+(?:"(?<double>[^"]+)"|`(?<tick>[^`]+)`|(?<plain>\S+))\s*$/u;
const PROXY_PREFIX = /^\s*Proxy check:/u;
// A File or Proxy check line behind a list bullet or number is not read as one, so it is reported.
const BULLETED_RECORD = /^\s*(?:[-*+]|\d+[.)])\s+(?:File|Proxy check):/u;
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

export { normalize, readRecord };

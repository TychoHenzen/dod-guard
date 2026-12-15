// Reads the path of a step plan File line. A path that holds a space goes in double quotes or backticks,
// because the closing mark shows where it ends. A plain path ends at its first space, and only a note in
// parentheses may follow it, because `docs/old name.md` and `docs/a.md section 3` look the same otherwise.
// Pure: it returns what the line says and leaves the plan's record and its report to step-plan-parse.mjs.

// After the colon, up to the first character of the path. Nothing there means no File line, as for a bare `File:`.
const FILE_PREFIX = /^\s*File:\s*(?=\S)/u;
const QUOTED = /^(?:"(?<double>[^"]*)"|`(?<tick>[^`]*)`)/u;
const MARK_NAMES = new Map([
  ['"', "double quote"],
  ["`", "backtick"],
]);
const PLAIN = /^\S+/u;
// What may follow a plain path: nothing, or a note that opens with a parenthesis.
const PLAIN_NOTE = /^(?:\s*|\s+\(.*)$/su;

const SPELLING =
  "put a path that holds a space in double quotes or backticks, and a note after a plain path in parentheses";

// A quoted path ends at its closing mark, so any note may follow it. An empty one names no file.
function quotedPath({ double, tick }) {
  const file = double ?? tick;
  if (file.trim() === "") {
    return { file: "", problem: "whose quotes hold no path; write the path between them" };
  }
  return { file, problem: "" };
}

// A plain path is the text up to the first space. Text after it that is not a parenthesized note stays
// reported, yet the path is still read as it always was, so a plan posted earlier names the same file.
function plainPath(rest) {
  const [file] = PLAIN.exec(rest);
  if (PLAIN_NOTE.test(rest.slice(file.length))) {
    return { file, problem: "" };
  }
  return { file, problem: `with text after its path; ${SPELLING}` };
}

// { file, problem } for a File line, or null for any other line. file is "" when the line names no usable path,
// and problem is "" when the line is well formed, else the reason that fits after "has a File line".
function readFileLine(line) {
  const prefix = FILE_PREFIX.exec(line);
  if (prefix === null) {
    return null;
  }
  const rest = line.slice(prefix[0].length);
  const quoted = QUOTED.exec(rest);
  if (quoted) {
    return quotedPath(quoted.groups);
  }
  const mark = MARK_NAMES.get(rest[0]);
  if (mark !== undefined) {
    return { file: "", problem: `whose closing mark is missing; end the path with a ${mark}` };
  }
  return plainPath(rest);
}

// A path as a File line spells it: in double quotes when it holds a space, so a report shows what to write.
function spelledPath(file) {
  if (file.includes(" ")) {
    return `"${file}"`;
  }
  return file;
}

export { readFileLine, spelledPath };

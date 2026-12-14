// Each changed file's hunks from `git diff --unified=0`: git's start numbers
// and the removed (base) and added (head) line texts, without the +/- prefix.
import { normalizePath } from "./pr-gate-paths.mjs";
import { unquoteGitPath } from "./pr-gate-unquote.mjs";

const HUNK = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;
const SIDE_PREFIX = /^[ab]\//;
const BASE_HEADER = "--- ";
const HEAD_HEADER = "+++ ";

// git adds a tab after a name that contains a space, so one trailing tab goes.
// A quoted name holds its side prefix inside the quotes, so it is read back
// before the prefix is cut.
function pathOf(field) {
  let name = field;
  if (name.endsWith("\t")) {
    name = name.slice(0, -1);
  }
  if (name === "/dev/null") {
    return null;
  }
  return unquoteGitPath(name).replace(SIDE_PREFIX, "");
}

function startHunk(file, match) {
  file.hunks.push({
    base: { start: Number(match[1]), lines: [] },
    head: { start: Number(match[2]), lines: [] },
  });
}

// The "---" and "+++" lines name both sides; git's other header lines (index,
// mode, rename) are not used.
function readHeader(file, line) {
  if (line.startsWith(BASE_HEADER)) {
    file.basePath = pathOf(line.slice(BASE_HEADER.length));
    return;
  }
  if (line.startsWith(HEAD_HEADER)) {
    file.headPath = pathOf(line.slice(HEAD_HEADER.length));
  }
}

function readLine(file, line) {
  const match = HUNK.exec(line);
  if (match !== null) {
    startHunk(file, match);
    return;
  }
  const hunk = file.hunks.at(-1);
  if (hunk === undefined) {
    readHeader(file, line);
    return;
  }
  if (line.startsWith("-")) {
    hunk.base.lines.push(line.slice(1));
    return;
  }
  if (line.startsWith("+")) {
    hunk.head.lines.push(line.slice(1));
  }
}

// Lines before the first "diff --git" belong to no file and are skipped.
function readFiles(output) {
  const files = [];
  for (const line of output.split("\n")) {
    if (line.startsWith("diff --git ")) {
      files.push({ basePath: null, headPath: null, hunks: [] });
      continue;
    }
    const file = files.at(-1);
    if (file !== undefined) {
      readLine(file, line);
    }
  }
  return files;
}

// Keyed by the path at HEAD, or by the merge-base path for a deleted file. A
// pure rename has no "---" or "+++" lines, so it has no entry.
export function parseHunks(output) {
  const byPath = new Map();
  for (const { basePath, headPath, hunks } of readFiles(output)) {
    const path = headPath ?? basePath;
    if (path !== null) {
      byPath.set(normalizePath(path), hunks);
    }
  }
  return byPath;
}

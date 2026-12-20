import { deletedPaths } from "./deleted-paths.mjs";
import { HUNK_HEADER, recordHunkLine, startHunk } from "./diff-hunks.mjs";
import { unquoteDiffPath } from "./diff-paths.mjs";
import { isGeneratedPath } from "./generated-paths.mjs";
import { quietFiles } from "./quiet-files.mjs";

const SIDE_LINE_PREFIX_LENGTH = 4;
const NEWLINE = /\r?\n/u;

// Reads the path from a `--- ` or `+++ ` line.
function sideLinePath(line) {
  return unquoteDiffPath(line.slice(SIDE_LINE_PREFIX_LENGTH));
}

// A deleted file's `+++ /dev/null` side names no path, so the file is keyed by
// the path on its `---` side. It adds no line, which leaves its entry in the
// added map empty, as for a file the diff only trims, while its removed lines
// can hold a LEFT thread.
function selectDiffFile(file, changed) {
  if (!file) {
    return;
  }
  if (!changed.added.has(file)) {
    changed.added.set(file, new Set());
    changed.removed.set(file, new Set());
  }
  return file;
}

function recordSideLine(state, line, changed) {
  if (line.startsWith("--- ")) {
    state.oldPath = sideLinePath(line);
  }
  if (line.startsWith("+++ ")) {
    state.file = selectDiffFile(sideLinePath(line) ?? state.oldPath, changed);
    state.oldPath = undefined;
  }
}

function recordDiffLine(state, line, changed) {
  if (state.oldLeft > 0 || state.newLeft > 0) {
    recordHunkLine(state, line, changed);
    return;
  }
  const hunk = line.match(HUNK_HEADER);
  if (hunk) {
    startHunk(state, hunk);
    return;
  }
  recordSideLine(state, line, changed);
}

// Maps each post-image path, or the old path of a deleted file, to the
// final-state line numbers the diff adds (`added`) and to the original-state
// line numbers it removes (`removed`), and lists in diff order the paths the
// diff deletes (`deleted`) and the files it changes without adding a line,
// with their slot text (`quiet`).
function parseDiffLines(diff) {
  const lines = diff.split(NEWLINE);
  const changed = { added: new Map(), removed: new Map() };
  const state = { file: undefined, oldPath: undefined, finalLine: 0, oldLine: 0, oldLeft: 0, newLeft: 0 };
  for (const line of lines) {
    recordDiffLine(state, line, changed);
  }
  for (const path of [...changed.added.keys()]) {
    if (isGeneratedPath(path)) {
      changed.added.delete(path);
      changed.removed.delete(path);
    }
  }
  const deleted = deletedPaths(lines);
  return { ...changed, deleted, quiet: quietFiles(lines, changed, deleted) };
}

function parseChangedLines(diff) {
  return parseDiffLines(diff).added;
}

export { parseChangedLines, parseDiffLines };

import { deletedPaths } from "./deleted-paths.mjs";
import { HUNK_HEADER, recordHunkLine, startHunk } from "./diff-hunks.mjs";
import { unquoteDiffPath } from "./diff-paths.mjs";
import { isGeneratedPath } from "./generated-paths.mjs";

const SIDE_LINE_PREFIX_LENGTH = 4;
const NEWLINE = /\r?\n/u;

// Reads the path from a `--- ` or `+++ ` line.
function sideLinePath(line) {
  return unquoteDiffPath(line.slice(SIDE_LINE_PREFIX_LENGTH));
}

// A deleted file's `+++ /dev/null` side has no final state, so it records no
// changed lines.
function selectDiffFile(line, changed) {
  const file = sideLinePath(line);
  if (file === null) {
    return;
  }
  if (!changed.added.has(file)) {
    changed.added.set(file, new Set());
    changed.removed.set(file, new Set());
  }
  return file;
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
  if (line.startsWith("+++ ")) {
    state.file = selectDiffFile(line, changed);
  }
}

// Maps each post-image path to the final-state line numbers the diff adds
// (`added`) and to the original-state line numbers it removes (`removed`), and
// lists in diff order the paths the diff deletes (`deleted`).
function parseDiffLines(diff) {
  const lines = diff.split(NEWLINE);
  const changed = { added: new Map(), removed: new Map() };
  const state = { file: undefined, finalLine: 0, oldLine: 0, oldLeft: 0, newLeft: 0 };
  for (const line of lines) {
    recordDiffLine(state, line, changed);
  }
  for (const path of [...changed.added.keys()]) {
    if (isGeneratedPath(path)) {
      changed.added.delete(path);
      changed.removed.delete(path);
    }
  }
  return { ...changed, deleted: deletedPaths(lines) };
}

function parseChangedLines(diff) {
  return parseDiffLines(diff).added;
}

export { parseChangedLines, parseDiffLines };

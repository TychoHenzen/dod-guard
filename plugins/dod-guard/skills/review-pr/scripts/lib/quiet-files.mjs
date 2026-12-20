import { headerPath } from "./deleted-paths.mjs";
import { barePath } from "./diff-paths.mjs";
import { isGeneratedPath } from "./generated-paths.mjs";

const GIT_HEADER = "diff --git ";

// Each extended header line of one file's block in a Git diff, by its prefix.
const HEADER_FIELDS = [
  ["rename from ", "renamedFrom"],
  ["rename to ", "target"],
  ["copy from ", "copiedFrom"],
  ["copy to ", "target"],
  ["old mode ", "oldMode"],
  ["new mode ", "newMode"],
  ["new file mode ", "created"],
  ["deleted file mode ", "deleted"],
];

function readField(block, line) {
  for (const [prefix, key] of HEADER_FIELDS) {
    if (line.startsWith(prefix)) {
      block[key] = line.slice(prefix.length);
    }
  }
}

// Every line inside a hunk starts with a marker, so only Git's own header lines
// can match a prefix here, as in deletedPaths.
function readBlocks(lines) {
  const blocks = [];
  for (const line of lines) {
    if (line.startsWith(GIT_HEADER)) {
      blocks.push({ header: line });
    } else if (blocks.length > 0) {
      readField(blocks.at(-1), line);
    }
  }
  return blocks;
}

function blockPath(block) {
  return block.target === undefined ? headerPath(block.header) : barePath(block.target);
}

// What happened to a file that adds no line. A rename or copy comes first
// because its old path is what a reviewer needs to search for.
function note(block, hasRemovals) {
  if (block.renamedFrom !== undefined) {
    return `renamed from ${barePath(block.renamedFrom)}`;
  }
  if (block.copiedFrom !== undefined) {
    return `copied from ${barePath(block.copiedFrom)}`;
  }
  if (hasRemovals) {
    return "only removes lines";
  }
  if (block.created !== undefined) {
    return "added, no lines to show";
  }
  if (block.oldMode !== undefined && block.newMode !== undefined) {
    return `mode changed from ${block.oldMode} to ${block.newMode}`;
  }
  return "changed, no lines to show";
}

// A file the diff deletes has its own slot, and a file that adds a line has a
// plain one.
function isQuiet(block, path, { added, deleted }) {
  return (
    block.deleted === undefined && !deleted.includes(path) && !(added.get(path)?.size > 0) && !isGeneratedPath(path)
  );
}

// The files that change without adding a line: a kept file that only loses
// lines, a rename, a copy, a mode change, and a binary or empty file, in diff
// order. Each is `{ path, text }`, the text being the slot text.
function quietFiles(lines, { added, removed }, deleted) {
  const found = new Map();
  for (const block of readBlocks(lines)) {
    const path = blockPath(block);
    if (!found.has(path) && isQuiet(block, path, { added, deleted })) {
      found.set(path, `${path} (${note(block, removed.get(path)?.size > 0)})`);
    }
  }
  return [...found].map(([path, text]) => ({ path, text }));
}

export { quietFiles };

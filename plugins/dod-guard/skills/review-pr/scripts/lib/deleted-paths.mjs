import { unquoteDiffPath } from "./diff-paths.mjs";
import { isGeneratedPath } from "./generated-paths.mjs";

const GIT_HEADER = "diff --git ";
const DELETED_MODE = "deleted file mode ";
const NEW_MODE = "new file mode ";

// The header of a created or deleted file names one path twice, so each side is
// half of it, spaces included. A deleted binary or empty file has no `---`
// line, which leaves this header as the only place its path stands.
function headerPath(header) {
  const sides = header.slice(GIT_HEADER.length);
  return unquoteDiffPath(sides.slice(0, (sides.length - 1) / 2));
}

// The paths a diff deletes, in diff order, without generated files and
// sidecars. Every line inside a hunk starts with a marker, so only Git's own
// header lines can match here.
function deletedPaths(lines) {
  const deleted = new Set();
  let header;
  for (const line of lines) {
    if (line.startsWith(GIT_HEADER)) {
      header = line;
    }
    if (line.startsWith(DELETED_MODE)) {
      deleted.add(headerPath(header));
    }
    // Git writes a file that changes its type as a deletion and then a creation
    // of the same path, which still exists afterwards.
    if (line.startsWith(NEW_MODE)) {
      deleted.delete(headerPath(header));
    }
  }
  return [...deleted].filter((path) => !isGeneratedPath(path));
}

export { deletedPaths, headerPath };

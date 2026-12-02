// Compares the quality findings of the files a pull request changes with
// the same files at the merge base.

import {
  GENERATED_PATHS,
  isGenerated,
  normalizePath,
} from "./pr-gate-paths.mjs";
import { groupBy } from "./pr-gate-key.mjs";
import { absorbMoves } from "./pr-gate-moves.mjs";
import { pairFile } from "./pr-gate-pair.mjs";
import { renameInMessages } from "./pr-gate-rename.mjs";
import { isWorse } from "./pr-gate-severity.mjs";

const groupAt = (groups, key) => groups.get(key) ?? [];

function byFile(violations, excludes) {
  const kept = violations.filter(
    (violation) => !isGenerated(violation.file, excludes),
  );
  return groupBy(kept, (violation) => normalizePath(violation.file));
}

// fresh and resolved stay placed entries until absorbMoves reads them.
function addFile(total, { pairs, fresh, resolved }) {
  for (const [head, base] of pairs) {
    total.existing.push(head);
    if (isWorse(head, base)) total.worsened.push({ ...head, was: base });
  }
  total.fresh.push(...fresh);
  total.resolved.push(...resolved);
}

/**
 * Classify every finding in the changed files. `files` is
 * `[{ path, basePath, hunks }]` from changedFiles, and `head` and `base` are
 * the scanner's violations for HEAD and the merge base, scanned with the
 * same roots.
 */
export function classifyChanges({
  files,
  head,
  base,
  excludes = GENERATED_PATHS,
}) {
  const headByFile = byFile(head, excludes);
  const baseByFile = byFile(renameInMessages(base, files), excludes);
  const total = { fresh: [], existing: [], resolved: [], worsened: [] };
  // An added file has basePath null, which is never a key, so it pairs with
  // nothing.
  for (const { path, basePath, hunks = [] } of files) {
    addFile(
      total,
      pairFile({
        head: groupAt(headByFile, path),
        base: groupAt(baseByFile, basePath),
        hunks,
      }),
    );
  }
  return absorbMoves(total);
}

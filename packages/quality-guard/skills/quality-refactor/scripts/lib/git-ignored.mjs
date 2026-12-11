// CI scans a fresh checkout, which never holds a file git ignores. A local
// scan that read such scratch files would report findings CI never sees, so
// the walk asks git which untracked files it ignores and leaves them out.

import { spawnSync } from "node:child_process";

// --directory names a wholly ignored folder once instead of every file in it.
const LIST_IGNORED = [
  "ls-files",
  "-z",
  "--others",
  "--ignored",
  "--exclude-standard",
  "--directory",
];

// Ignored files scattered through a large tree can pass spawnSync's 1 MB
// default.
const MAX_OUTPUT = 512 * 1024 * 1024;

const NOTHING_IGNORED = new Set();

/**
 * Untracked paths git ignores under `root`, relative to it with forward
 * slashes. A directory ends in "/", and "./" means `root` itself. Outside a
 * git work tree, or without git, the set is empty and the scan reads every
 * file as it always has.
 */
export function gitIgnoredPaths(root) {
  const result = spawnSync("git", LIST_IGNORED, {
    cwd: root,
    encoding: "utf8",
    maxBuffer: MAX_OUTPUT,
  });
  if (result.error || result.status !== 0) return NOTHING_IGNORED;
  return new Set(result.stdout.split("\0").filter(Boolean));
}

/**
 * The ignore set for walking the directory `rel` (relative to the root). A
 * folder named on the command line is scanned in full even when git ignores
 * it, because the user asked for it by name.
 */
export function ignoredUnder(ignored, rel) {
  const dir = `${rel}/`;
  for (const path of ignored) {
    if (path === "./" || (path.endsWith("/") && dir.startsWith(path)))
      return NOTHING_IGNORED;
  }
  return ignored;
}

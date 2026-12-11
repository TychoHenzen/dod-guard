// CI scans a fresh checkout, which never holds a file git ignores. Every
// scanner read of the checkout goes through this one view, so no reader can
// see scratch files that CI would not.

import { existsSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { gitIgnoredPaths, isIgnored } from "./git-ignored.mjs";
import { readText } from "./walk.mjs";

function entriesOf(dir) {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

// Git ignores `at`, and no path named on the command line covers it.
function hiddenFrom({ ignored, asked }, at) {
  if (!isIgnored(ignored, at)) return false;
  return !asked.some((top) => at === top || at.startsWith(`${top}/`));
}

/**
 * A read-only window onto the checkout under `root`, built once per scan.
 * `exists`, `list` and `read` take absolute paths and never return a path git
 * ignores. A path named on the command line (`named`) is scanned in full even
 * when git ignores it, so everything at or below it stays visible.
 */
export function createCheckoutView(root, named = []) {
  const ignored = gitIgnoredPaths(root);
  const rel = (path) => relative(root, path).split(sep).join("/");
  const asked = named.map(rel).filter((path) => isIgnored(ignored, path));
  const hides = (path) => hiddenFrom({ ignored, asked }, rel(path));
  const visible = (dir) => (entry) => !hides(join(dir, entry.name));
  return {
    root,
    rel,
    exists: (path) => !hides(path) && existsSync(path),
    read: (path) => (hides(path) ? null : readText(path)),
    list: (dir) => entriesOf(dir).filter(visible(dir)),
  };
}

// Source file discovery.

import { readdirSync, readFileSync } from "node:fs";
import { extname, join, relative, sep } from "node:path";
import {
  IGNORED_DIRS,
  IGNORED_FILE_PATTERNS,
  LANG_BY_EXT,
  isTestPath,
} from "./config.mjs";
import { gitIgnoredPaths } from "./git-ignored.mjs";
import { splitLines } from "./offsets.mjs";
import { collectTarget } from "./walk-target.mjs";

/** Control bytes never found in hand-written source.
 * This is the binary guard. */
const BINARY_MARKER = /[\x00-\x08\x0e-\x1f]/;

/** Normalize to forward slashes so output is OS-independent. */
function toPosix(p) {
  return p.split(sep).join("/");
}

/** Read a text file, or return null when it is unreadable or binary. */
export function readText(path) {
  try {
    const text = readFileSync(path, "utf8");
    return BINARY_MARKER.test(text) ? null : text;
  } catch {
    return null;
  }
}

/** A path an `--exclude` fragment names, or one git ignores. */
function skipped(ctx, rel, isDirectory) {
  const anchored = `/${rel}`;
  if (ctx.excludes.some((frag) => anchored.includes(frag))) return true;
  return ctx.ignored.has(isDirectory ? `${rel}/` : rel);
}

/**
 * Recursive descent honoring `IGNORED_DIRS`, `ctx.excludes` and the paths
 * git ignores. Calls `onFile(entry, full, rel)` for every plain file. `ctx`
 * is `{ root, excludes, ignored }`, where `ignored` comes from
 * `gitIgnoredPaths`.
 */
function visitEntry({ dir, ctx, onFile, entry }) {
  const full = join(dir, entry.name);
  const rel = toPosix(relative(ctx.root, full));
  if (skipped(ctx, rel, entry.isDirectory())) return;
  if (entry.isDirectory()) {
    if (!IGNORED_DIRS.has(entry.name)) walkDir(full, ctx, onFile);
    return;
  }
  if (entry.isFile()) onFile(entry, full, rel);
}

export function walkDir(dir, ctx, onFile) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) visitEntry({ dir, ctx, onFile, entry });
}

/**
 * Collect scannable files under each target path. Targets may be files or
 * directories. `root` anchors the relative paths used in reports. A walked
 * folder skips what git ignores under `root`, and a target named directly is
 * still read.
 */
export function collectFiles(targets, root, excludes) {
  const out = [];
  const take = (entry, full, rel) => {
    if (IGNORED_FILE_PATTERNS.some((re) => re.test(entry.name))) return;
    const lang = LANG_BY_EXT[extname(entry.name).toLowerCase()];
    if (lang) out.push({ path: full, rel, lang });
  };
  const scope = { root, excludes, ignored: gitIgnoredPaths(root) };
  for (const target of targets)
    collectTarget({ target, scope, take, out, walk: walkDir });
  const seen = new Set();
  return out.filter((file) => !seen.has(file.rel) && seen.add(file.rel));
}

/**
 * Read each file and attach its raw text, line array, and test/prod role.
 * `testPaths` are repo-declared test-support fragments (`--test-path`).
 */
export function loadFiles(files, testPaths = []) {
  const loaded = [];
  for (const file of files) {
    const source = readText(file.path);
    if (source === null) continue;
    loaded.push({
      ...file,
      source,
      lines: splitLines(source),
      isTest: isTestPath(file.rel, testPaths),
    });
  }
  return loaded;
}

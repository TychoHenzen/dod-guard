// Finds the ruff line-length that governs one Python file, so line-length
// judges it against the width its repository's ruff formatter writes.

import { existsSync, readFileSync } from "node:fs";
import { extname, resolve } from "node:path";
import { ancestorDirs, joinRel } from "./config-dirs.mjs";
import { tomlEntries } from "./ruff-toml.mjs";

// In ruff's own order of preference within one directory. `table` is where the
// file keeps ruff's settings.
const CONFIGS = [
  { name: ".ruff.toml", table: [] },
  { name: "ruff.toml", table: [] },
  { name: "pyproject.toml", table: ["tool", "ruff"] },
];

const isUnder = (path, table) => table.every((name, i) => path[i] === name);

// Anything but a positive integer is no width. TOML allows "_" between digits.
function validWidth(value) {
  const width = Number(value?.replaceAll("_", ""));
  return Number.isInteger(width) && width > 0 ? width : null;
}

// Null when the file is no ruff config, which only a pyproject.toml without
// ruff's table is. A config that sets no usable line-length has a null width.
function ruffSettings(text, table) {
  const own = tomlEntries(text).filter((entry) => isUnder(entry.path, table));
  if (table.length > 0 && own.length === 0) return null;
  const key = [...table, "line-length"].join(".");
  const set = own.find((entry) => entry.path.join(".") === key);
  return { width: validWidth(set?.value) };
}

function settingsIn(root, dir) {
  for (const { name, table } of CONFIGS) {
    const path = resolve(root, dir, name);
    if (!existsSync(path)) continue;
    const settings = ruffSettings(readFileSync(path, "utf8"), table);
    if (settings !== null) return { ...settings, source: joinRel(dir, name) };
  }
  return null;
}

// The nearest ruff config decides alone, even when it sets no width.
function lookUp(settingsAt, relFile) {
  for (const dir of ancestorDirs(relFile)) {
    const found = settingsAt(dir);
    if (found !== null) return found.width === null ? null : found;
  }
  return null;
}

/**
 * Build a resolver for one scan. It maps a root-relative POSIX path to
 * `{ width, source }`, where `source` is the deciding ruff config relative to
 * `root`, or null for a non-Python file, a file no config gives a width, or a
 * read that fails.
 */
export function createRuffResolver(root) {
  const read = new Map();
  const settingsAt = (dir) => {
    if (!read.has(dir)) read.set(dir, settingsIn(root, dir));
    return read.get(dir);
  };
  return (relFile) => {
    if (extname(relFile).toLowerCase() !== ".py") return null;
    // ASSUMPTION: a config that exists but cannot be read ends the search with
    // the default, as it would stop ruff itself.
    try {
      return lookUp(settingsAt, relFile);
    } catch {
      return null;
    }
  };
}

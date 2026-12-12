// Finds the line width a file's own repository formats it at, so `line-length`
// judges the file against that width instead of a fixed one.

import { extname, isAbsolute, relative, resolve, sep } from "node:path";
import { LANG_BY_EXT } from "./config.mjs";
import { createChainFinder } from "./formatter-width-chain.mjs";
import { widthFromChain } from "./formatter-width-layers.mjs";
import { createEditorconfigResolver } from "./editorconfig-width.mjs";
import { createRuffResolver } from "./ruff-width.mjs";

// The scanner's "ts" family is exactly the set Biome's JS formatter handles.
const JS_EXTENSIONS = new Set(
  Object.keys(LANG_BY_EXT).filter((ext) => LANG_BY_EXT[ext] === "ts"),
);
const FALLBACK = Object.freeze({ width: null, source: "default" });

// Root-relative POSIX path of a file, or null when it lies outside the root.
function rootRelative(root, filePath) {
  const rel = relative(root, resolve(root, filePath)).split(sep).join("/");
  const outside = rel === ".." || rel.startsWith("../") || isAbsolute(rel);
  return outside ? null : rel;
}

// Null for a file Biome's JS formatter never sees or does not format.
function createBiomeResolver(root) {
  const chainOf = createChainFinder(root);
  return (relFile) => {
    if (!JS_EXTENSIONS.has(extname(relFile).toLowerCase())) return null;
    const chain = chainOf(relFile);
    return chain === null ? null : widthFromChain(chain, relFile);
  };
}

/**
 * Build a resolver for one scan. It maps a scanned file's absolute or
 * root-relative path to `{ width, source }`: `source` is the deciding config
 * relative to `settingsRoot` (Biome, .editorconfig or ruff), or "default" with
 * a null width when none governs the file. `settingsRoot` is where the configs
 * are read, and defaults to `root`. The pull-request gate points it at the
 * merge base, so a pull request cannot change the width that judges it.
 */
export function createWidthResolver(root, settingsRoot = root) {
  // In order of precedence: the first source with a width decides.
  const sources = [
    createBiomeResolver(settingsRoot),
    createEditorconfigResolver(settingsRoot),
    createRuffResolver(settingsRoot),
  ];
  return (filePath) => {
    const relFile = rootRelative(root, filePath);
    if (relFile === null) return FALLBACK;
    const decided = sources.reduce(
      (found, source) => found ?? source(relFile),
      null,
    );
    return decided ?? FALLBACK;
  };
}

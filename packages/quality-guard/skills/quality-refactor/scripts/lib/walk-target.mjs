import { statSync } from "node:fs";
import { extname, relative } from "node:path";
import { LANG_BY_EXT } from "./config.mjs";
import { ignoredUnder } from "./git-ignored.mjs";

// `scope` is `{ root, excludes, ignored }`, the walk context of collectFiles.
export function collectTarget({ target, scope, take, out, walk }) {
  let info;
  try {
    info = statSync(target);
  } catch {
    return;
  }
  const rel = relative(scope.root, target).split("\\").join("/");
  if (info.isDirectory()) {
    walk(target, { ...scope, ignored: ignoredUnder(scope.ignored, rel) }, take);
    return;
  }
  const lang = LANG_BY_EXT[extname(target).toLowerCase()];
  if (lang) out.push({ path: target, rel, lang });
}

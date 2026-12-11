import { statSync } from "node:fs";
import { extname } from "node:path";
import { LANG_BY_EXT } from "./config.mjs";

// `scope` is `{ view, excludes }`, the walk context of collectFiles. A target
// named on the command line is read even when git ignores it.
export function collectTarget({ target, scope, take, out, walk }) {
  let info;
  try {
    info = statSync(target);
  } catch {
    return;
  }
  if (info.isDirectory()) {
    walk(target, scope, take);
    return;
  }
  const lang = LANG_BY_EXT[extname(target).toLowerCase()];
  if (lang) out.push({ path: target, rel: scope.view.rel(target), lang });
}

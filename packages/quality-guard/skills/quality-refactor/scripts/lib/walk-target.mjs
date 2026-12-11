import { statSync } from "node:fs";
import { extname, relative } from "node:path";
import { LANG_BY_EXT } from "./config.mjs";
import { ignoredUnder } from "./git-ignored.mjs";

export function collectTarget({
  target,
  root,
  excludes,
  ignored,
  take,
  out,
  walk,
}) {
  let info;
  try {
    info = statSync(target);
  } catch {
    return;
  }
  const rel = relative(root, target).split("\\").join("/");
  if (info.isDirectory()) {
    walk(target, { root, excludes, ignored: ignoredUnder(ignored, rel) }, take);
    return;
  }
  const lang = LANG_BY_EXT[extname(target).toLowerCase()];
  if (lang) out.push({ path: target, rel, lang });
}

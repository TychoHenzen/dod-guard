// Text and path helpers the package readers share.

import { posix } from "node:path";

export const literal = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

export function lineAtOffset(text, offset) {
  return text.slice(0, offset).split("\n").length;
}

/** The 1-based line of the first match, or line 1 when nothing matches. */
export function lineMatching(text, pattern) {
  const offset = text.search(pattern);
  return offset === -1 ? 1 : lineAtOffset(text, offset);
}

/** Joins a repository-relative folder and a path; the root folder is "". */
export function joinRel(dir, path) {
  const joined = posix.join(dir, path.replaceAll("\\", "/"));
  return joined.replace(/\/$/, "").replace(/^\.$/, "");
}

export function dirOf(rel) {
  const dir = posix.dirname(rel);
  return dir === "." ? "" : dir;
}

/** True when `path` is `dir` itself or lies under it. */
export function isInside(dir, path) {
  return dir === "" || path === dir || path.startsWith(`${dir}/`);
}

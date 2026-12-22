// npm source that reaches another package without a declared dependency. Node
// resolves both a relative path into a sibling folder and a workspace name that
// package.json leaves out, so only the source shows them. Rust and .NET
// compilers reject both.

import { dirOf, isInside, joinRel, lineAtOffset } from "./package-text.mjs";

const IMPORT = new RegExp(
  [
    String.raw`\b(?:import|export)\b[^;"'\x60]*?\bfrom\s*["']([^"'\n]+)["']`,
    String.raw`\b(?:import|require)\s*\(?\s*["']([^"'\n]+)["']`,
  ].join("|"),
  "g",
);
const LEAD = 5;

// `code` is the source with comments and strings blanked at the same offsets.
// An import inside one has a blanked lead-in, so the two texts differ there.
function isCode({ source, code }, quote) {
  const lead = (text) => text.slice(Math.max(0, quote - LEAD), quote);
  return lead(source) === lead(code);
}

export function importsIn({ source, code }) {
  return Array.from(source.matchAll(IMPORT), (match) => {
    const target = match[1] ?? match[2];
    const offset = match.index + match[0].length - target.length - 1;
    return { target, offset };
  })
    .filter(({ offset }) => isCode({ source, code }, offset - 1))
    .map(({ target, offset }) => ({
      target,
      line: lineAtOffset(source, offset),
    }));
}

const deepestFirst = (left, right) => right.dir.length - left.dir.length;

const ownerOf = (path, packages) =>
  packages.find(({ dir }) => isInside(dir, path));

function packageName(target) {
  const parts = target.split("/");
  return parts.slice(0, target.startsWith("@") ? 2 : 1).join("/");
}

function reached({ rel, owner, target }, packages) {
  if (target.startsWith(".")) {
    return ownerOf(joinRel(dirOf(rel), target), packages);
  }
  const name = packageName(target);
  if (owner.links.some((link) => link.name === name)) {
    return null;
  }
  return packages.find((candidate) => candidate.name === name);
}

/** Imports in `files` that cross a package border without a declaration. */
export function undeclaredImports({ files, scans, packages }) {
  const npm = packages.filter(({ kind }) => kind === "npm").sort(deepestFirst);
  return files
    .filter(({ lang }) => lang === "ts")
    .flatMap((file) => {
      const owner = ownerOf(file.rel, npm);
      if (owner === undefined) { return []; }
      const code = scans.get(file.rel)?.code ?? "";
      return importsIn({ source: file.source, code }).flatMap((found) => {
        const to = reached({ rel: file.rel, owner, ...found }, npm);
        if (!to || to === owner) { return []; }
        return [{ file, from: owner, to, ...found }];
      });
    });
}

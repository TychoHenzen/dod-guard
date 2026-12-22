// npm source that reaches another package without a declared dependency. Node
// resolves both a relative path into a sibling folder and a workspace name that
// package.json leaves out, so only the source shows them. Rust and .NET
// compilers reject both.

import { lineAt } from "./offsets.mjs";
import { dirOf, isInside, joinRel } from "./package-text.mjs";

const GAP = String.raw`(?:\s|/\*[^*]*\*+(?:[^/*][^*]*\*+)*/)*`;
// The span between the keyword and "from" stops at the next import or export,
// so a file with no quote or semicolon still reads in linear time.
const CLAUSE = String.raw`(?:(?!\b(?:import|export)\b)[^;"'\x60])*?`;
const IMPORT = new RegExp(
  [
    String.raw`\b(?:import|export)\b${CLAUSE}\b(?<from>from)${GAP}`,
    String.raw`\b(?<call>import|require)${GAP}\(?${GAP}`,
  ]
    .map((lead, index) => `${lead}(?:"(?<d${index}>[^"\\n]+)"|` +
      `'(?<s${index}>[^'\\n]+)'|\x60(?<t${index}>[^\x60$\\n]+)\x60)`)
    .join("|"),
  "dg",
);

const targetIn = ({ d0, s0, t0, d1, s1, t1 }) =>
  d0 ?? s0 ?? t0 ?? d1 ?? s1 ?? t1;

// `code` is the source with comments and strings blanked at the same offsets,
// so the keyword before the specifier is blank inside either one.
export function importsIn({ source, code, starts }) {
  return Array.from(source.matchAll(IMPORT), ({ groups, indices }) => {
    const [offset, end] = indices.groups.from ?? indices.groups.call;
    const word = source.slice(offset, end);
    return { target: targetIn(groups), offset, word };
  })
    .filter(({ offset, word }) => code.startsWith(word, offset))
    .map(({ target, offset }) => ({ target, line: lineAt(starts, offset) }));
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
      const { code, starts } = scans.get(file.rel);
      const imports = importsIn({ source: file.source, code, starts });
      return imports.flatMap((found) => {
        const to = reached({ rel: file.rel, owner, ...found }, npm);
        if (!to || to === owner) { return []; }
        return [{ file, from: owner, to, ...found }];
      });
    });
}

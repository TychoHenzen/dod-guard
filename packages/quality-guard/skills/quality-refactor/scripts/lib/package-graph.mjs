// The repository's own packages and the dependencies their manifests declare on
// each other. Dependencies on outside packages are left out.

import { isCargoManifest, readCargoPackages } from "./package-cargo.mjs";
import { isDotnetManifest, readDotnetPackages } from "./package-dotnet.mjs";
import { isNpmManifest, readNpmPackages } from "./package-npm.mjs";
import { dirOf } from "./package-text.mjs";
import { walkDir } from "./walk.mjs";

const READERS = [
  { accepts: isNpmManifest, read: readNpmPackages },
  { accepts: isCargoManifest, read: readCargoPackages },
  { accepts: isDotnetManifest, read: readDotnetPackages },
];

function manifestsUnder(view, excludes) {
  const found = [];
  walkDir(view.root, { view, excludes }, (entry, full, rel) => {
    if (!READERS.some(({ accepts }) => accepts(entry.name))) { return; }
    const text = view.read(full);
    if (text === null) { return; }
    found.push({ fileName: entry.name, rel, dir: dirOf(rel), text });
  });
  return found;
}

export function collectPackages(view, excludes) {
  const manifests = manifestsUnder(view, excludes);
  return READERS.flatMap(({ accepts, read }) =>
    read(manifests.filter(({ fileName }) => accepts(fileName))),
  );
}

// Windows accepts a project path in any case, so project paths compare in
// lower case.
const samePath = (left, right) => left.toLowerCase() === right.toLowerCase();

function targetOf(link, siblings) {
  if (link.rel !== undefined) {
    return siblings.find(({ rel }) => samePath(rel, link.rel));
  }
  if (link.dir !== undefined) {
    return siblings.find(({ dir }) => dir === link.dir);
  }
  return siblings.find(({ name }) => name === link.name);
}

/** Every dependency between two of `packages`, as `{ from, to, line }`. */
export function packageEdges(packages) {
  return packages.flatMap((from) => {
    const siblings = packages.filter(({ kind }) => kind === from.kind);
    return from.links
      .map((link) => ({ from, to: targetOf(link, siblings), line: link.line }))
      .filter(({ to }) => to !== undefined && to !== from);
  });
}

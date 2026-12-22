// The repository's own packages and the dependencies their manifests declare on
// each other. Dependencies on outside packages are left out.

import { isCargoManifest, readCargoPackages } from "./package-cargo.mjs";
import {
  isDotnetManifest,
  isSharedBuildFile,
  readDotnetPackages,
  sharedReferences,
} from "./package-dotnet.mjs";
import { isNpmManifest, readNpmPackages } from "./package-npm.mjs";
import { dirOf } from "./package-text.mjs";
import { walkDir } from "./walk.mjs";

const READERS = [
  { accepts: isNpmManifest, read: readNpmPackages },
  { accepts: isCargoManifest, read: readCargoPackages },
  { accepts: isDotnetManifest, read: readDotnetPackages },
];

const isRead = (fileName) =>
  isSharedBuildFile(fileName) ||
  READERS.some(({ accepts }) => accepts(fileName));

function manifestsUnder(view, excludes) {
  const found = [];
  walkDir(view.root, { view, excludes }, (entry, full, rel) => {
    const text = isRead(entry.name) ? view.read(full) : null;
    if (text !== null) {
      found.push({ fileName: entry.name, rel, dir: dirOf(rel), text });
    }
  });
  return found;
}

/** The checkout's packages, and the references its shared build files add. */
export function collectPackages(view, excludes) {
  const manifests = manifestsUnder(view, excludes);
  const named = (accepts) =>
    manifests.filter(({ fileName }) => accepts(fileName));
  return {
    packages: READERS.flatMap(({ accepts, read }) => read(named(accepts))),
    shared: sharedReferences(named(isSharedBuildFile)),
  };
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

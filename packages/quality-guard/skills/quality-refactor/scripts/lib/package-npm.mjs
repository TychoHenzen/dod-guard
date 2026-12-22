// Reads package.json files as packages.

import { lineMatching, literal } from "./package-text.mjs";

// ASSUMPTION: a dev dependency counts, because a package that ships one bundled
// file lists what it bundles under devDependencies.
const FIELDS = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
];

function parsed(text) {
  try {
    // trim also drops a byte order mark, which JSON.parse rejects.
    return JSON.parse(text.trim());
  } catch {
    return null;
  }
}

function linksOf(json, text) {
  const names = FIELDS.flatMap((field) => Object.keys(json[field] ?? {}));
  return [...new Set(names)].map((name) => ({
    name,
    line: lineMatching(text, new RegExp(`"${literal(name)}"\\s*:`)),
  }));
}

function readOne({ rel, dir, text }) {
  const json = parsed(text);
  // ASSUMPTION: a package.json that lists workspaces only groups the packages
  // under it, and one with no name only sets options for its folder.
  if (typeof json?.name !== "string" || json.workspaces !== undefined) {
    return [];
  }
  const line = lineMatching(text, /"name"\s*:/);
  const links = linksOf(json, text);
  return [{ kind: "npm", name: json.name, rel, dir, line, links }];
}

export const isNpmManifest = (fileName) => fileName === "package.json";

export const readNpmPackages = (manifests) => manifests.flatMap(readOne);

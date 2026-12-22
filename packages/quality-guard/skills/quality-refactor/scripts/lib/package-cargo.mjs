// Reads Cargo.toml files as packages.

import {
  belowTable,
  belowWorkspaceTable,
  dependencyFields,
  unquoted,
} from "./cargo-dependencies.mjs";
import {
  isInside,
  joinRel,
  lineMatching,
  literal,
} from "./package-text.mjs";
import { tomlEntries } from "./ruff-toml.mjs";

function workspaceTables(parsed) {
  return parsed
    .filter(({ entries }) =>
      entries.some(({ path }) => path[0] === "workspace"),
    )
    .map(({ dir, entries }) => ({
      dir,
      shared: dependencyFields(entries, belowWorkspaceTable),
    }))
    .sort((left, right) => right.dir.length - left.dir.length);
}

// `workspace = true` takes the path and name from the nearest workspace root.
function source({ key, fields, dir }, workspaces) {
  if (fields.workspace !== "true") { return { fields, dir }; }
  const root = workspaces.find((workspace) => isInside(workspace.dir, dir));
  return { fields: root?.shared.get(key) ?? {}, dir: root?.dir ?? dir };
}

function linksOf({ dir, text, entries }, workspaces) {
  const found = dependencyFields(entries, belowTable);
  return Array.from(found, ([key, fields]) => {
    const from = source({ key, fields, dir }, workspaces);
    const { path, package: name = key } = from.fields;
    const line = lineMatching(
      text,
      new RegExp(`^[^#\\n]*(?<![\\w-])${literal(key)}["']?[ \\t]*[.=\\]]`, "m"),
    );
    return path === undefined
      ? { name, line }
      : { dir: joinRel(from.dir, path), line };
  });
}

function nameOf(entries) {
  const entry = entries.find(({ path }) => path.join(".") === "package.name");
  return entry === undefined ? undefined : unquoted(entry.value);
}

export const isCargoManifest = (fileName) => fileName === "Cargo.toml";

export function readCargoPackages(manifests) {
  const parsed = manifests.map((manifest) => ({
    ...manifest,
    entries: tomlEntries(manifest.text),
  }));
  const workspaces = workspaceTables(parsed);
  return parsed.flatMap((manifest) => {
    const name = nameOf(manifest.entries);
    if (name === undefined) { return []; }
    const { rel, dir, text } = manifest;
    const line = lineMatching(text, /^\s*name\s*=/m);
    const links = linksOf(manifest, workspaces);
    return [{ kind: "cargo", name, rel, dir, line, links }];
  });
}

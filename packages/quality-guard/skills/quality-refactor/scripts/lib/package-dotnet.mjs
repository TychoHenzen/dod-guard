// Reads .NET project files as packages, named after the file.

import { posix } from "node:path";
import { joinRel, lineAtOffset } from "./package-text.mjs";

// A quoted attribute value may hold ">", so the tag ends outside every quote.
const REFERENCE = /<ProjectReference\b((?:"[^"]*"|'[^']*'|[^"'>])*)>/g;
const INCLUDE = /\bInclude\s*=\s*(?:"([^"]*)"|'([^']*)')/;
const COMMENT = /<!--[\s\S]*?-->/g;
const OWN_FOLDER =
  /\$\((?:MSBuild(?:ThisFile|Project)Directory|ProjectDir)\)[\\/]?/gi;

// Newlines stay, so a finding keeps its line.
const withoutComments = (text) =>
  text.replace(COMMENT, (comment) => comment.replace(/[^\n]/g, " "));

function linkTo(include, dir, line) {
  const path = include.replace(OWN_FOLDER, "");
  // A property or wildcard the scan cannot expand could hide any project, so
  // the link is reported and never dropped.
  if (/\$\(|\*/.test(path)) {
    return { unresolved: include, line };
  }
  return { rel: joinRel(dir, path), line };
}

function includesIn(text) {
  const source = withoutComments(text);
  return Array.from(source.matchAll(REFERENCE)).flatMap((match) => {
    const found = INCLUDE.exec(match[1]);
    const value = found?.[1] ?? found?.[2] ?? "";
    const line = lineAtOffset(source, match.index);
    return value
      .split(";")
      .map((include) => include.trim())
      .filter((include) => include !== "")
      .map((include) => ({ include, line }));
  });
}

function readOne({ rel, dir, text }) {
  const name = posix.basename(rel, posix.extname(rel));
  const links = includesIn(text).map(({ include, line }) =>
    linkTo(include, dir, line),
  );
  return { kind: "dotnet", name, rel, dir, line: 1, links };
}

export const isDotnetManifest = (fileName) =>
  /\.(?:cs|fs|vb)proj$/i.test(fileName);

export const readDotnetPackages = (manifests) => manifests.map(readOne);

export const isSharedBuildFile = (fileName) =>
  /^Directory\.Build\.(?:props|targets)$/i.test(fileName);

/**
 * Project references a shared build file adds to every project below it. Its
 * conditions decide which projects get one, so the scan cannot place them.
 */
export const sharedReferences = (files) =>
  files.flatMap(({ rel, text }) =>
    includesIn(text).map(({ include, line }) => ({ rel, line, include })),
  );

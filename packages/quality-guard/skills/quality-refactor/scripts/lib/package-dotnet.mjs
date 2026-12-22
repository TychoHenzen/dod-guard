// Reads .NET project files as packages, named after the file.

import { posix } from "node:path";
import { joinRel, lineAtOffset } from "./package-text.mjs";

const REFERENCE = /<ProjectReference\s[^>]*?\bInclude\s*=\s*"([^"]+)"/g;
const COMMENT = /<!--[\s\S]*?-->/g;
const OWN_FOLDER =
  /\$\((?:MSBuildThisFileDirectory|MSBuildProjectDirectory|ProjectDir)\)[\\/]?/gi;

// Newlines stay, so a finding keeps its line.
const withoutComments = (text) =>
  text.replace(COMMENT, (comment) => comment.replace(/[^\n]/g, " "));

function linkTo(include, dir, line) {
  const path = include.trim().replace(OWN_FOLDER, "");
  // A property the scan cannot expand could hide any project, so the link is
  // reported and never dropped.
  if (path.includes("$(")) { return { unresolved: include.trim(), line }; }
  return { rel: joinRel(dir, path), line };
}

function linksOf(text, dir) {
  const source = withoutComments(text);
  return [...source.matchAll(REFERENCE)].flatMap((match) => {
    const line = lineAtOffset(source, match.index);
    const includes = match[1].split(";").filter((part) => part.trim() !== "");
    return includes.map((include) => linkTo(include, dir, line));
  });
}

function readOne({ rel, dir, text }) {
  const name = posix.basename(rel, posix.extname(rel));
  return { kind: "dotnet", name, rel, dir, line: 1, links: linksOf(text, dir) };
}

export const isDotnetManifest = (fileName) =>
  /\.(?:cs|fs|vb)proj$/i.test(fileName);

export const readDotnetPackages = (manifests) => manifests.map(readOne);

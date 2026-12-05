// C# partial types measured as one unit across their sibling files.

import { readdirSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { IGNORED_FILE_PATTERNS, severityFor } from "./config.mjs";
import { splitLines } from "./offsets.mjs";
import { strip } from "./strip.mjs";
import { push } from "./violations.mjs";
import { readText } from "./walk.mjs";

/** Compiler and source-generator output that legitimately shares a partial. */
const GENERATED_PARTIAL = /\.g(?:\.i)?\.cs$/i;
const PARTIAL_PREFIX = /\bpartial\s+(?:record\s+)?$/;
const NAMESPACE = /\bnamespace\s+([\w.]+)/;

/** Modifiers may sit on earlier lines: read back to the previous statement. */
function partialTypes(code, types) {
  return types.filter((type) => {
    const ends = [";", "{", "}"].map((end) =>
      code.lastIndexOf(end, type.offset),
    );
    return PARTIAL_PREFIX.test(code.slice(Math.max(...ends) + 1, type.offset));
  });
}

function namespaceOf(code) {
  return NAMESPACE.exec(code)?.[1] ?? null;
}

function declares(code, name) {
  const pattern = new RegExp(
    String.raw`\bpartial\s+(?:record\s+)?(?:class|struct|interface|record)\s+` +
      name +
      String.raw`\b`,
  );
  return pattern.test(code);
}

function isHandwritten(name) {
  if (!name.toLowerCase().endsWith(".cs")) return false;
  if (GENERATED_PARTIAL.test(name)) return false;
  return !IGNORED_FILE_PATTERNS.some((pattern) => pattern.test(name));
}

function siblingSources(path) {
  let names;
  try {
    names = readdirSync(dirname(path));
  } catch {
    return [];
  }
  const own = basename(path);
  return names
    .filter((name) => name !== own && isHandwritten(name))
    .map((name) => readText(join(dirname(path), name)))
    .filter((source) => source !== null);
}

function siblingsIn(path, namespace) {
  return siblingSources(path)
    .map((source) => ({
      code: strip(source, "cs").code,
      lines: splitLines(source).length,
    }))
    .filter((sibling) => namespaceOf(sibling.code) === namespace);
}

// Only a hand-written C# file on disk has siblings worth reading.
function measurablePartials(file, code, types) {
  if (file.lang !== "cs" || !file.path) return [];
  if (!isHandwritten(basename(file.path))) return [];
  return partialTypes(code, types);
}

/**
 * A partial type split across hand-written files in one directory is one class
 * to its readers. Measure every declaring file together so that moving members
 * into another `partial` file does not hide a long class from `file-length`.
 */
export function checkPartialTypes({ file, config, code, types, out }) {
  const partials = measurablePartials(file, code, types);
  if (partials.length === 0) return;
  const siblings = siblingsIn(file.path, namespaceOf(code));
  for (const type of partials) {
    const parts = siblings.filter((part) => declares(part.code, type.name));
    if (parts.length === 0) continue;
    const total = parts.reduce((sum, p) => sum + p.lines, file.lines.length);
    push({
      out,
      file,
      line: type.line,
      rule: "partial-type-length",
      severity: severityFor(config, "partial-type-length", total),
      message:
        `partial ${type.kind} ${type.name} spans ${parts.length + 1} files ` +
        `totaling ${total} lines`,
      metric: total,
    });
  }
}

// C# partial types measured as one unit across their sibling files.

import { basename, dirname, join } from "node:path";
import { IGNORED_FILE_PATTERNS, severityFor } from "./config.mjs";
import { splitLines } from "./offsets.mjs";
import { strip } from "./strip.mjs";
import { push } from "./violations.mjs";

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

// The view leaves out sibling files git ignores, which a fresh checkout lacks.
function siblingSources(path, view) {
  const own = basename(path);
  return view
    .list(dirname(path))
    .filter((entry) => entry.name !== own && isHandwritten(entry.name))
    .map((entry) => view.read(join(dirname(path), entry.name)))
    .filter((source) => source !== null);
}

function siblingsIn({ path, view }, namespace) {
  return siblingSources(path, view)
    .map((source) => ({
      code: strip(source, "cs").code,
      lines: splitLines(source).length,
    }))
    .filter((sibling) => namespaceOf(sibling.code) === namespace);
}

// Only a hand-written C# file in a checkout has siblings worth reading.
function measurablePartials({ file, view }, code, types) {
  if (file.lang !== "cs" || !file.path || !view) return [];
  if (!isHandwritten(basename(file.path))) return [];
  return partialTypes(code, types);
}

/**
 * A partial type split across hand-written files in one directory is one class
 * to its readers. Measure every declaring file together so that moving members
 * into another `partial` file does not hide a long class from `file-length`.
 */
export function checkPartialTypes({ file, view, config, code, types, out }) {
  const partials = measurablePartials({ file, view }, code, types);
  if (partials.length === 0) return;
  const siblings = siblingsIn({ path: file.path, view }, namespaceOf(code));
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

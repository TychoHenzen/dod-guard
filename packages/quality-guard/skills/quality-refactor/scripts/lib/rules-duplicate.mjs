import { DUPLICATE_WINDOW } from "./config.mjs";
import { suggestionFor } from "./rule-suggestions.mjs";
import { blankWrappedImports } from "./rules-duplicate-imports.mjs";

const TRIVIAL_LINE = /^[\s{}()[\];,]*$/;
const COMMENT_LINE = /^\s*(\/\/|#|\*|\/\*)/;
const IMPORT_LINE = /^\s*(import|export)\b[^;]*\bfrom\b/;
// Only directive forms match; "using var x = ..." and "using (...)" are
// statements and fail the single-name-then-semicolon shape.
const CS_USING = new RegExp(
  String.raw`^\s*(?:global\s+)?using\s+(?:static\s+)?` +
    String.raw`(?:\w+\s*=\s*)?[\w.:]+(?:<[^>]*>)?\s*;\s*$`,
);
const MIN_DISTINCT_LINES = 4;

function normalizeLines(file) {
  return blankWrappedImports(file.lines).map((line) => {
    if (
      COMMENT_LINE.test(line) ||
      IMPORT_LINE.test(line) ||
      (file.lang === "cs" && CS_USING.test(line))
    ) {
      return "";
    }
    return line.trim().replace(/\s+/g, " ");
  });
}

function windowsOf(file) {
  const lines = normalizeLines(file);
  const found = [];
  for (let i = 0; i + DUPLICATE_WINDOW <= lines.length; i += 1) {
    const slice = lines.slice(i, i + DUPLICATE_WINDOW);
    if (slice.some((line) => TRIVIAL_LINE.test(line))) continue;
    if (new Set(slice).size < MIN_DISTINCT_LINES) continue;
    found.push({ key: slice.join("\n"), file: file.rel, line: i + 1 });
  }
  return found;
}

function firstPerFile(group) {
  const seen = new Set();
  return group.filter((hit) => {
    const key = `${hit.file}:${Math.floor(hit.line / DUPLICATE_WINDOW)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// The gate keys a finding by its message, so the sites must list in an order
// that is the same on every system. Plain code-unit order ignores the locale
// and the file system's case rules, which decide the order files are read in.
function bySite(left, right) {
  if (left.file !== right.file) return left.file < right.file ? -1 : 1;
  return left.line - right.line;
}

function bucketWindows(files) {
  const buckets = new Map();
  for (const file of files) {
    for (const hit of windowsOf(file)) {
      const bucket = buckets.get(hit.key) ?? [];
      bucket.push(hit);
      buckets.set(hit.key, bucket);
    }
  }
  return buckets;
}

function emitGroup({ hits, config, reported, out }) {
  const bounds = config.thresholds["duplicate-block"];
  const severity =
    bounds.high !== null && hits.length > bounds.high ? "high" : "medium";
  const where = hits.map((hit) => `${hit.file}:${hit.line}`).join(", ");
  for (const hit of hits) {
    const key = `${hit.file}:${hit.line}`;
    if (reported.has(key)) continue;
    reported.add(key);
    out.push({
      file: hit.file,
      line: hit.line,
      rule: "duplicate-block",
      severity,
      message: `${DUPLICATE_WINDOW}-line block duplicated at ${where}`,
      metric: hits.length,
      suggestion: suggestionFor("duplicate-block"),
      span: DUPLICATE_WINDOW,
    });
  }
}

export function checkDuplication(files, config) {
  const out = [];
  const reported = new Set();
  for (const group of bucketWindows(files).values()) {
    const hits = firstPerFile(group).sort(bySite);
    if (hits.length >= 2) emitGroup({ hits, config, reported, out });
  }
  return out;
}

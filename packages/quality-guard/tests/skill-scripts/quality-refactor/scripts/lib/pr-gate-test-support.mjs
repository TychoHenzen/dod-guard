import { classifyChanges } from "../../../../../skills/quality-refactor/scripts/lib/pr-gate-compare.mjs";

/** A scanner finding; every field can be overridden. */
export const finding = (overrides = {}) => ({
  file: "a.cs",
  line: 1,
  rule: "line-length",
  severity: "medium",
  message: "line is 130 chars",
  metric: 130,
  ...overrides,
});

/** A comment-bloat finding on a block of `n` lines starting at `line`. */
export const bloat = (file, line, n) => {
  const advice = "keep the why, cut the rest";
  const message = `${n}-line comment over 3 line(s) of code - ${advice}`;
  const rule = "comment-bloat";
  return finding({ file, line, rule, message, metric: n, span: n });
};

/** One side of a diff hunk: its start line and the texts of its lines. */
export const side = (start, ...lines) => ({ start, lines });

/** A diff hunk: the removed (base) side and the added (head) side. */
export const hunk = (base, head) => ({ base, head });

export const modified = (path, hunks = []) => ({
  path,
  basePath: path,
  hunks,
});

/** Classify findings for one modified file (a.cs) unless `files` says otherwise. */
export const classify = (head, base, files = [modified("a.cs")]) =>
  classifyChanges({ files, head, base });

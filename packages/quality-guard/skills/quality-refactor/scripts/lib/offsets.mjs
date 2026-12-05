// Offset and line primitives: line splitting and lookup, and bracket matching.

/**
 * A text's lines, counted as `wc -l` counts them: the empty text after a final
 * newline is no line. A last line without a newline still counts.
 */
export function splitLines(source) {
  const lines = source.split(/\r?\n/);
  if (lines.at(-1) === "") lines.pop();
  return lines;
}

/** Index of every line start, for O(log n) offset -> line lookups. */
export function lineIndex(code) {
  const starts = [0];
  for (let i = 0; i < code.length; i += 1) {
    if (code[i] === "\n") starts.push(i + 1);
  }
  return starts;
}

export function lineAt(starts, offset) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= offset) {
      lo = mid;
      continue;
    }
    hi = mid - 1;
  }
  return lo + 1;
}

/**
 * Start of the declaration that ends at `offset`: the offset just past the
 * last `;`, `{` or `}` before it, or 0. The text from there to `offset` holds
 * the attributes, modifiers and return type of a header found at `offset`.
 */
export function boundaryBefore(code, offset) {
  let i = offset - 1;
  while (i >= 0 && !";{}".includes(code[i])) i -= 1;
  return i + 1;
}

/** Offset of the bracket matching the one at `open`, or -1. */
export function matchBracket(code, open, pair) {
  const [left, right] = pair;
  let depth = 0;
  for (let i = open; i < code.length; i += 1) {
    if (code[i] === left) {
      depth += 1;
      continue;
    }
    if (code[i] !== right) continue;
    depth -= 1;
    if (depth === 0) return i;
  }
  return -1;
}

// Where a finding's line sits against its file's diff hunks: the HEAD line
// of an unchanged base line, or the hunk a changed line belongs to.

function inRange(side, line) {
  const offset = line - side.start;
  return offset >= 0 && offset < side.lines.length;
}

const changed = (index, side, line) => ({
  hunk: index,
  text: side.lines[line - side.start].trim(),
});

// { line } for an unchanged base line, else { hunk, text } for a changed one.
export function placeBase(hunks, line) {
  let shift = 0;
  for (const [index, { base, head }] of hunks.entries()) {
    if (inRange(base, line)) return changed(index, base, line);
    if (line < base.start + Math.max(base.lines.length, 1)) break;
    shift += head.lines.length - base.lines.length;
  }
  return { line: line + shift };
}

// { hunk, text } for a HEAD line a hunk adds or replaces, else { line }.
export function placeHead(hunks, line) {
  for (const [index, { head }] of hunks.entries()) {
    if (inRange(head, line)) return changed(index, head, line);
  }
  return { line };
}

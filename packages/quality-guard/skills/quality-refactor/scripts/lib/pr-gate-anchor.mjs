// Where a finding's line sits against its file's diff hunks: the HEAD line
// of an unchanged base line, or the hunk a changed line belongs to.

function inRange(side, line) {
  const offset = line - side.start;
  return offset >= 0 && offset < side.lines.length;
}

// git numbers an empty side by the line before the change.
const headLineAfter = ({ head }) => head.start + Math.max(head.lines.length, 1);

// A block is told apart by all its lines, because its first is often a
// generic opener. `below` marks a block that runs on past the hunk.
function changed(hunks, index, { name, line, span }) {
  const side = hunks[index][name];
  const offset = line - side.start;
  const block = side.lines.slice(offset, offset + span);
  const text = block.map((each) => each.trim()).join("\n");
  const placed = { hunk: index, text };
  if (offset + span <= side.lines.length) return placed;
  return { ...placed, below: headLineAfter(hunks[index]) };
}

// { line } for an unchanged base line, else { hunk, text } for a changed one.
export function placeBase(hunks, line, span = 1) {
  let shift = 0;
  for (const [index, { base, head }] of hunks.entries()) {
    if (inRange(base, line))
      return changed(hunks, index, { name: "base", line, span });
    if (line < base.start + Math.max(base.lines.length, 1)) break;
    shift += head.lines.length - base.lines.length;
  }
  return { line: line + shift };
}

// { hunk, text } for a HEAD line a hunk adds or replaces, else { line }.
export function placeHead(hunks, line, span = 1) {
  for (const [index, { head }] of hunks.entries()) {
    if (inRange(head, line))
      return changed(hunks, index, { name: "head", line, span });
  }
  return { line };
}

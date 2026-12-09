// The line bounds of one level-two section, for the description writers that edit lines in place.
// markdownSection in lib/acceptance-criteria.mjs returns the text alone, not where it sits.

const isHeading = (line, heading) => !line.fenced && line.text.trimEnd() === heading;
const isSectionStart = (line) => !line.fenced && line.text.startsWith("## ");

// Returns { start, end }, the index of the heading line and of the line after the section's last one,
// or null when no unfenced line is that heading. marked comes from markedLines.
function sectionBounds(marked, heading) {
  const start = marked.findIndex((line) => isHeading(line, heading));
  if (start < 0) {
    return null;
  }
  const next = marked.findIndex((line, at) => at > start && isSectionStart(line));
  if (next < 0) {
    return { start, end: marked.length };
  }
  return { start, end: next };
}

export { sectionBounds };

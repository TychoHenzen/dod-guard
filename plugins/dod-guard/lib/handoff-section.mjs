// Finds a level-two section that a later stage appends to the `## Implementation handoff` comment:
// the preflight checkpoint or the conflict triage record. Their readers share this, so a rebuild
// copies each section the same way. A heading inside a fenced block is an example, not a section.
import { markedLines } from "./acceptance-criteria.mjs";

function untilNextHeading(entries) {
  const end = entries.findIndex((line) => !line.fenced && line.text.startsWith("## "));
  if (end < 0) {
    return entries;
  }
  return entries.slice(0, end);
}

// Returns { count, section }: how many sections carry the heading, and for the first one the heading
// line and everything under it up to the next level-two heading outside a fence, trailing blank lines
// dropped, ending in one newline. With no section, count is 0 and section is null.
function handoffSection(text, heading) {
  const marked = markedLines(text);
  const isHeading = (line) => !line.fenced && line.text.trimEnd() === heading;
  const start = marked.findIndex(isHeading);
  if (start < 0) {
    return { count: 0, section: null };
  }
  const body = untilNextHeading(marked.slice(start + 1)).map((line) => line.text);
  return { count: marked.filter(isHeading).length, section: `${[heading, ...body].join("\n").trimEnd()}\n` };
}

export { handoffSection };

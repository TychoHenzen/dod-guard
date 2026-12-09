// Reads the `## Acceptance criteria` checklist of an issue body. complete-pr
// closure and review-pr slots both read criteria, so one parser owns the rule.
// issue-body-records, record-readers, and closure-records share its line and fence readers, and the
// description writers of complete-pr share its section bounds.
// Every function is pure.

function lines(text) {
  return String(text ?? "").replace(/\r\n/g, "\n");
}

// A fence opens with three or more backticks or tildes and closes on a line of
// only the same character, at least as many (CommonMark). A backtick fence's
// info string cannot contain a backtick, so "```x```" does not open one.
const FENCE_OPEN = /^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/;
const FENCE_CLOSE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;

function closesFence(text, open) {
  const fence = FENCE_CLOSE.exec(text)?.[1];
  return Boolean(fence) && fence[0] === open[0] && fence.length >= open.length;
}

// Marks each line with whether it sits inside a fenced code block. Fence lines
// count as fenced, so no heading or checkbox is read from an example.
function markedLines(text) {
  let open = null;
  return lines(text)
    .split("\n")
    .map((line) => {
      if (open !== null) {
        if (closesFence(line, open)) {
          open = null;
        }
        return { text: line, fenced: true };
      }
      open = FENCE_OPEN.exec(line)?.[1] ?? null;
      return { text: line, fenced: open !== null };
    });
}

const TRAILING_BLANKS = /[ \t]+$/;

function isHeading(line, title) {
  return !line.fenced && line.text.replace(TRAILING_BLANKS, "") === title;
}

// Returns { start, end }, the index of the `## <heading>` line and of the line after the section's
// last one (the next level-two heading outside a fence, else the end), or null when no unfenced line
// is that heading. Only a trailing space or tab is ignored, so a heading ending in a non-breaking
// space is not one. marked comes from markedLines. markdownSection, which gives the text, and the
// complete-pr description writers, which edit lines in place, both go through here, so they cannot
// disagree on where a section is.
function sectionBounds(marked, heading) {
  const start = marked.findIndex((line) => isHeading(line, `## ${heading}`));
  if (start < 0) {
    return null;
  }
  const next = marked.findIndex((line, at) => at > start && !line.fenced && line.text.startsWith("## "));
  if (next < 0) {
    return { start, end: marked.length };
  }
  return { start, end: next };
}

// Returns the text under one level-two heading, up to the next level-two
// heading. Headings inside fenced code blocks are examples, not structure.
function markdownSection(body, heading) {
  const marked = markedLines(body);
  const bounds = sectionBounds(marked, heading);
  if (bounds === null) {
    return "";
  }
  const rest = marked.slice(bounds.start + 1, bounds.end).map((line) => line.text);
  if (bounds.end === marked.length) {
    return rest.join("\n");
  }
  return rest.map((text) => `${text}\n`).join("");
}

// A checkbox item at any indent, checked ([x] or [X]) or not ([ ]).
const CHECKBOX_ITEM = /^\s*- \[([ xX])\](.*)$/;
const INDENTED = /^[ \t]+\S/;

// Returns every checkbox item under `## Acceptance criteria`, in document
// order, as { text, checked }. A checkbox inside a fenced example is skipped.
// An indented line after a checkbox line (a wrapped line or a nested bullet)
// belongs to that item and joins its text with a newline, up to the next
// checkbox item or the next unindented non-blank line. A nested checkbox is
// its own item. Fenced lines are never part of an item.
function acceptanceCriteria(body) {
  const items = [];
  let open = null;
  const unfenced = markedLines(markdownSection(body, "Acceptance criteria")).filter((line) => !line.fenced);
  for (const line of unfenced) {
    const match = CHECKBOX_ITEM.exec(line.text);
    if (match !== null) {
      open = { first: match[2].trim(), rest: [], checked: match[1] !== " " };
      items.push(open);
    } else if (open !== null && INDENTED.test(line.text)) {
      open.rest.push(line.text.trimEnd());
    } else if (line.text.trim() !== "") {
      open = null;
    }
  }
  return items.map(({ first, rest, checked }) => ({ text: [first, ...rest].join("\n"), checked }));
}

export { acceptanceCriteria, lines, markdownSection, markedLines, sectionBounds };

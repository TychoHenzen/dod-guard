// Reads the `## Acceptance criteria` checklist of an issue body. complete-pr
// closure and review-pr slots both read criteria, so one parser owns the rule.
// issue-body-records, record-readers, and closure-records share its line and fence readers.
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

// The one trailing-blank rule for a heading line: every Unicode blank counts, a non-breaking space
// too, because a heading that looks right on GitHub should read as that heading.
function isHeading(line, title) {
  return !line.fenced && line.text.trimEnd() === title;
}

// Returns { start, end }, the `## <heading>` line and the line after its section, or null when no
// unfenced line is that heading. markdownSection and the
// complete-pr description writers both read bounds here, so they cannot disagree on a heading.
function sectionBounds(marked, heading) {
  const start = marked.findIndex((line) => isHeading(line, `## ${heading}`));
  if (start < 0) {
    return null;
  }
  const next = [...marked.keys()].find((at) => at > start && !marked[at].fenced && marked[at].text.startsWith("## "));
  return { start, end: next ?? marked.length };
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
// order, as { text, checked, parent }. A checkbox inside a fenced example is
// skipped. An indented line after a checkbox line (a wrapped line or a nested
// bullet) belongs to that item and joins its text with a newline, up to the
// next checkbox item or the next unindented non-blank line. A nested checkbox
// is its own item, and its `parent` is the index of the item it sits under
// (the nearest earlier item with less indent), or null for a top-level item.
// Fenced lines are never part of an item.
// ASSUMPTION: indent is the count of leading whitespace characters, so a tab
// counts as one space; a mix of tabs and spaces can misplace a nested box.
function acceptanceItems(body) {
  const items = [];
  const open = [];
  const unfenced = markedLines(markdownSection(body, "Acceptance criteria")).filter((line) => !line.fenced);
  for (const line of unfenced) {
    const match = CHECKBOX_ITEM.exec(line.text);
    const indent = line.text.length - line.text.trimStart().length;
    if (match !== null) {
      while (open.length > 0 && open.at(-1).indent >= indent) {
        open.pop();
      }
      const item = {
        first: match[2].trim(),
        rest: [],
        checked: match[1] !== " ",
        indent,
        parent: open.at(-1)?.at ?? null,
      };
      open.push({ indent, at: items.length, item });
      items.push(item);
    } else if (open.length > 0 && INDENTED.test(line.text)) {
      open.at(-1).item.rest.push(line.text.trimEnd());
    } else if (line.text.trim() !== "") {
      open.length = 0;
    }
  }
  return items.map(({ first, rest, checked, parent }) => ({ text: [first, ...rest].join("\n"), checked, parent }));
}

// The same items without their nesting: { text, checked }, in document order.
function acceptanceCriteria(body) {
  return acceptanceItems(body).map(({ text, checked }) => ({ text, checked }));
}

export { acceptanceCriteria, acceptanceItems, isHeading, lines, markdownSection, markedLines, sectionBounds };

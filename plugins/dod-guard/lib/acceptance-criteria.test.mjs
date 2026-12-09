// biome-ignore-all lint/correctness/noNodejsModules: node:test and node:assert are the test harness
import assert from "node:assert/strict";
import test from "node:test";
import { acceptanceCriteria, markdownSection, markedLines, sectionBounds } from "./acceptance-criteria.mjs";

// The one trailing character that String.trimEnd strips and a space-or-tab rule does not.
const NBSP_CODE_POINT = 0xa0;
const NBSP = String.fromCodePoint(NBSP_CODE_POINT);

test("markdownSection returns one heading's text and matches the heading literally", () => {
  const body = [
    "## Notes draft",
    "",
    "Decoy section.",
    "",
    "## Notes (draft)",
    "",
    "First line.",
    "### sub",
    "Second line.",
    "",
    "## Last",
    "",
    "Tail.",
    "",
  ].join("\n");
  assert.equal(markdownSection(body, "Notes (draft)"), "\nFirst line.\n### sub\nSecond line.\n\n");
  assert.equal(markdownSection(body, "Last"), "\nTail.\n");
  assert.equal(markdownSection(body, "Missing"), "");
  assert.equal(markdownSection("## Last\r\n\r\nTail.\r\n", "Last"), "\nTail.\n");
  assert.equal(markdownSection("Preamble\n## Last", "Last"), "");
});

test("sectionBounds returns the heading line and the line after the section", () => {
  const body = ["intro", "## One", "a", "```", "## fenced", "```", "b", "## Two", "c"].join("\n");

  assert.deepEqual(sectionBounds(markedLines(body), "One"), { start: 1, end: 7 });
  assert.deepEqual(sectionBounds(markedLines(body), "Two"), { start: 7, end: 9 });
  assert.equal(sectionBounds(markedLines(body), "fenced"), null);
  assert.equal(sectionBounds(markedLines(body), "Missing"), null);
});

test("sectionBounds and markdownSection take the same headings", () => {
  const cases = [
    ["trailing spaces and tabs", "## Notes \t\ntext\n## Next\n"],
    ["a trailing non-breaking space", `## Notes${NBSP}\ntext\n## Next\n`],
    ["a trailing carriage return", "## Notes\r\ntext\r\n## Next\r\n"],
    ["a leading space", " ## Notes\ntext\n## Next\n"],
  ];
  for (const [name, body] of cases) {
    const found = sectionBounds(markedLines(body), "Notes") !== null;
    assert.equal(found, markdownSection(body, "Notes") !== "", name);
  }
  assert.notEqual(sectionBounds(markedLines("## Notes \t\ntext\n"), "Notes"), null);
  assert.equal(sectionBounds(markedLines(`## Notes${NBSP}\ntext\n`), "Notes"), null);
});

const CRITERIA_BODY = [
  "## Outcome",
  "",
  "- [ ] not a criterion",
  "",
  "## Acceptance criteria",
  "",
  "- [ ] AC-01 first",
  "- [x] AC-02 second",
  "  - [X] nested third",
  "- plain bullet",
  "* [ ] star bullet",
  "",
  "## Verification",
  "",
  "- [ ] not a criterion",
  "",
].join("\n");
const CRITERIA = [
  { text: "AC-01 first", checked: false },
  { text: "AC-02 second", checked: true },
  { text: "nested third", checked: true },
];

test("acceptanceCriteria returns checked and unchecked items in document order", () => {
  assert.deepEqual(acceptanceCriteria(CRITERIA_BODY), CRITERIA);
});

test("acceptanceCriteria reads CRLF bodies", () => {
  assert.deepEqual(acceptanceCriteria(CRITERIA_BODY.replace(/\n/g, "\r\n")), CRITERIA);
});

test("acceptanceCriteria returns no items without the section or without checkboxes", () => {
  assert.deepEqual(acceptanceCriteria("## Outcome\n\n- [ ] x\n"), []);
  assert.deepEqual(acceptanceCriteria("## Acceptance criteria\n\n- plain\n"), []);
  assert.deepEqual(acceptanceCriteria(null), []);
  assert.deepEqual(acceptanceCriteria(undefined), []);
});

test("acceptanceCriteria skips a fenced example above the heading", () => {
  const body = [
    "## Outcome",
    "",
    "```md",
    "## Acceptance criteria",
    "- [ ] example only",
    "```",
    "",
    "## Acceptance criteria",
    "",
    "- [ ] AC-01 first",
    "- [x] AC-02 second",
    "",
    "## Verification",
    "",
    "- [ ] not a criterion",
  ].join("\n");
  assert.deepEqual(acceptanceCriteria(body), [
    { text: "AC-01 first", checked: false },
    { text: "AC-02 second", checked: true },
  ]);
  assert.equal(markdownSection(body, "Acceptance criteria"), "\n- [ ] AC-01 first\n- [x] AC-02 second\n\n");
});

test("acceptanceCriteria skips a fenced checkbox inside the section", () => {
  const body = [
    "## Acceptance criteria",
    "",
    "- [ ] AC-01 first",
    "",
    "```text",
    "- [ ] fenced item",
    "## Not a heading",
    "```",
    "",
    "- [x] AC-02 second",
    "",
    "## Verification",
    "",
    "- [ ] not a criterion",
  ].join("\n");
  assert.deepEqual(acceptanceCriteria(body), [
    { text: "AC-01 first", checked: false },
    { text: "AC-02 second", checked: true },
  ]);
});

test("a tilde fence hides its contents until a tilde line closes it", () => {
  const body = [
    "~~~",
    "## Acceptance criteria",
    "- [ ] tilde example",
    "~~~",
    "",
    "## Acceptance criteria",
    "",
    "~~~",
    "- [ ] tilde fenced",
    "```",
    "- [ ] still fenced",
    "## Not a heading",
    "~~~",
    "",
    "- [ ] AC-01 real",
  ].join("\n");
  assert.deepEqual(acceptanceCriteria(body), [{ text: "AC-01 real", checked: false }]);
});

test("an inline triple-backtick line does not hide the next checkbox", () => {
  const body = ["## Acceptance criteria", "", "```inline```", "- [ ] AC-01 after inline", "", "## Verification"].join(
    "\n",
  );
  assert.deepEqual(acceptanceCriteria(body), [{ text: "AC-01 after inline", checked: false }]);
});

const WRAPPED_BODY = [
  "## Acceptance criteria",
  "",
  "- [ ] AC-01 first line",
  "  wrapped line",
  "  - nested sub-bullet",
  "",
  "    - deeper bullet after a blank line",
  "- [x] AC-02 second",
  "- plain bullet ends the item",
  "  - indented under the plain bullet",
  "",
  "## Verification",
  "",
  "  - not a criterion line",
].join("\n");
const WRAPPED = [
  {
    text: "AC-01 first line\n  wrapped line\n  - nested sub-bullet\n    - deeper bullet after a blank line",
    checked: false,
  },
  { text: "AC-02 second", checked: true },
];

test("acceptanceCriteria keeps wrapped lines and nested bullets with their item", () => {
  assert.deepEqual(acceptanceCriteria(WRAPPED_BODY), WRAPPED);
});

test("acceptanceCriteria keeps continuation lines in a CRLF body", () => {
  assert.deepEqual(acceptanceCriteria(WRAPPED_BODY.replace(/\n/g, "\r\n")), WRAPPED);
});

test("a nested checkbox is its own item and takes the lines that follow it", () => {
  const body = [
    "## Acceptance criteria",
    "",
    "- [ ] AC-01 parent",
    "  - [x] nested child",
    "    detail of the child",
  ].join("\n");
  assert.deepEqual(acceptanceCriteria(body), [
    { text: "AC-01 parent", checked: false },
    { text: "nested child\n    detail of the child", checked: true },
  ]);
});

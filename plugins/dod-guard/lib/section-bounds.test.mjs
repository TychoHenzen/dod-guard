// sectionBounds and markdownSection read one heading rule, so a heading is a section to both or to neither.
// biome-ignore-all lint/correctness/noNodejsModules: node:test and node:assert are the test harness
import assert from "node:assert/strict";
import test from "node:test";
import { markdownSection, markedLines, sectionBounds } from "./acceptance-criteria.mjs";

const NBSP_CODE_POINT = 0xa0;
// The one trailing character that String.trimEnd strips and the space-or-tab rule does not.
const NBSP = String.fromCodePoint(NBSP_CODE_POINT);

test("sectionBounds returns the heading line and the line after the section", () => {
  const marked = markedLines(["intro", "## One", "a", "```", "## fenced", "```", "b", "## Two", "c"].join("\n"));

  assert.deepEqual(sectionBounds(marked, "One"), { start: 1, end: 7 });
  assert.deepEqual(sectionBounds(marked, "Two"), { start: 7, end: 9 });
  assert.equal(sectionBounds(marked, "fenced"), null);
  assert.equal(sectionBounds(marked, "Missing"), null);
});

test("sectionBounds and markdownSection take the same headings", () => {
  const cases = [
    ["a trailing space and tab", "## Notes \t\ntext\n## Next\n", true],
    ["a trailing carriage return", "## Notes\r\ntext\r\n## Next\r\n", true],
    ["a trailing non-breaking space", `## Notes${NBSP}\ntext\n## Next\n`, false],
    ["a leading space", " ## Notes\ntext\n## Next\n", false],
  ];
  for (const [name, body, isSection] of cases) {
    assert.equal(sectionBounds(markedLines(body), "Notes") !== null, isSection, name);
    assert.equal(markdownSection(body, "Notes") !== "", isSection, name);
  }
});

// sectionBounds, markdownSection and handoffSection read one heading rule, so a heading is a section
// to all of them or to none.
import assert from "node:assert/strict";
import test from "node:test";
import { markdownSection, markedLines, sectionBounds } from "./acceptance-criteria.mjs";
import { handoffSection } from "./handoff-section.mjs";
import { readPreflightCheckpoint } from "./preflight-checkpoint.mjs";

const NBSP_CODE_POINT = 0xa0;
// A trailing blank that is neither a space nor a tab, and that GitHub does not show.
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
    ["a trailing non-breaking space", `## Notes${NBSP}\ntext\n## Next\n`, true],
    ["a leading space", " ## Notes\ntext\n## Next\n", false],
  ];
  for (const [name, body, isSection] of cases) {
    assert.equal(sectionBounds(markedLines(body), "Notes") !== null, isSection, name);
    assert.equal(markdownSection(body, "Notes") !== "", isSection, name);
    assert.equal(handoffSection(body, "## Notes").count === 1, isSection, name);
  }
});

test("both checkpoint readers take a heading that ends in a non-breaking space", () => {
  const comment = [`## Preflight checkpoint${NBSP}`, "```json", '[{ "state": "present" }]', "```"].join("\n");

  assert.deepEqual(readPreflightCheckpoint(comment).rows, [{ state: "present" }]);
  assert.equal(handoffSection(comment, "## Preflight checkpoint").count, 1);
});

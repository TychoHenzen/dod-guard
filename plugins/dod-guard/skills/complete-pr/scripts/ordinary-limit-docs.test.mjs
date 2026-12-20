// Holds the written rules to the limit ordinary-proof.mjs enforces: an ordinary pull request closes exactly one issue.
// submit-draft-pr and the ordinary-path standard say so with both ways out, and the recorder's header comment no
// longer says the ordinary route writes a record on several issues.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const WHITESPACE = /\s+/gu;
const WAYS_OUT = [
  "one pull request per issue",
  "keep the closing line of one issue",
  "close the others by hand after the merge",
];

function textOf(relativePath) {
  return readFileSync(new URL(relativePath, import.meta.url), "utf8").replace(WHITESPACE, " ");
}

function missing(text, fragments) {
  return fragments.filter((fragment) => !text.includes(fragment));
}

test("submit-draft-pr says a pull request closes exactly one issue and gives both ways out", () => {
  const text = textOf("../../submit-draft-pr/SKILL.md");
  assert.ok(text.includes("A pull request closes exactly one issue"));
  assert.deepEqual(missing(text, WAYS_OUT), []);
});

test("the ordinary-path standard says a pull request closes exactly one issue and gives both ways out", () => {
  const text = textOf("../../../standards/project-workflow.md");
  assert.ok(text.includes("An ordinary pull request closes exactly one issue"));
  assert.deepEqual(
    missing(text, [
      "one pull request per issue",
      "keep the `Closes #<issue>` line of one issue",
      "close the others by hand after the merge",
    ]),
    [],
  );
});

test("the recorder header no longer says the ordinary route covers every linked closing issue", () => {
  const text = textOf("./lib/completion-recorder.mjs");
  assert.ok(text.includes("one ordinary completion record on the one issue the pull request closes"));
  assert.ok(!text.includes("ordinary (--ordinary): one ordinary completion record on every linked closing issue"));
});

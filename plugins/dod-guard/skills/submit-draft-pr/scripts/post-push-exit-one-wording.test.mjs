// Holds the three places that read an exit 1 of the post-push proof to the same two causes. A stale row is a line
// that names a planned row or a head the handoff was not observed at; a failing or unproven row is any other line,
// and the proof exits 1 for both. submit-draft-pr's "Structured-work convergence" tells them apart, and the two
// skills that rerun the proof after a push must not call every exit-1 line a stale row.
import assert from "node:assert/strict";
import { test } from "node:test";
import { missing, readSkill, sectionOf, sentence, WHITESPACE } from "./harness/skill-text.mjs";

const squash = (text) => text.replace(WHITESPACE, " ");
const submit = readSkill("../SKILL.md");
const postPushStep = squash(sectionOf(submit, "Structured-work convergence"));
const updateMode = squash(sectionOf(submit, "Update mode"));
const fixPrReview = squash(sectionOf(readSkill("../../fix-pr-review/SKILL.md"), "Update proven findings"));

const STALE_CAUSE = "a line that says `planned row`, or `is bound to <head>, expected <head>`, names a stale row";
const FAILING_CAUSE = sentence(
  "any other line (for example `has non-passing status failed`)",
  "names a failing or unproven row",
);
const OVERSTATEMENTS = ["Any exit-1 line is a stale row", "An exit-1 remainder stops and names the stale row ids"];

test("Keeps: the post-push step tells a stale handoff from a failing or unproven row", () => {
  assert.deepEqual(
    missing(postPushStep, [
      "Exit 1 is an actionable remainder with two causes, and each printed line tells which.",
      "A line that says `planned row`, or `is bound to <head>, expected <head>`, means the handoff was written",
      "Any other line (for example `has non-passing status failed`) is a failing or unproven row",
    ]),
    [],
  );
});

test("fix-pr-review names both causes of an exit-1 line instead of calling each one a stale row", () => {
  assert.deepEqual(missing(fixPrReview, [STALE_CAUSE, FAILING_CAUSE]), []);
  assert.deepEqual(
    OVERSTATEMENTS.filter((text) => fixPrReview.includes(text)),
    [],
  );
});

test("submit-draft-pr's Update mode names both causes of an exit-1 line instead of calling each one a stale row", () => {
  assert.deepEqual(missing(updateMode, [STALE_CAUSE, FAILING_CAUSE]), []);
  assert.deepEqual(
    OVERSTATEMENTS.filter((text) => updateMode.includes(text)),
    [],
  );
});

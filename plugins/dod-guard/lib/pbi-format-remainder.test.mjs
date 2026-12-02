import assert from "node:assert/strict";
import test from "node:test";
import { pbiFormatRemainder } from "./pbi-format-remainder.mjs";

const NOT_A_SCENARIO = "acceptance criterion is not written as Name: WHEN <condition> THEN <outcome>";

function criteria(...items) {
  return `## Acceptance criteria\n\n${items.map((item) => `- [ ] ${item}\n`).join("")}`;
}

const ONE_SCENARIO = criteria("AC-1 (R-1) Draw below limit: WHEN the hand holds six cards THEN the draw succeeds");

test("reports a requirement that states no SHALL or MUST and passes one that does", () => {
  const requirements = [
    "- R-1 Limit: The game SHALL reject an eighth card.",
    "- R-2 Full: The game returns hand-full.",
  ].join("\n");
  assert.deepEqual(pbiFormatRemainder(ONE_SCENARIO, requirements), ["R-2 requirement states no SHALL or MUST"]);
});

test("reads SHALL on an indented continuation line as part of its requirement", () => {
  const requirements = "- R-1 Limit: When the hand is full the game\n  SHALL reject the draw.";
  assert.deepEqual(pbiFormatRemainder(ONE_SCENARIO, requirements), []);
});

test("matches SHALL and MUST as whole uppercase words", () => {
  const requirements = [
    "- R-1 Limit: The game SHALL NOT draw a ninth card.",
    "- R-2 Limit: The game MUST NOT draw a ninth card.",
    "- R-3 Log: The game shall log each draw.",
    "- R-4 Screen: The MUSTER screen opens.",
  ].join("\n");
  assert.deepEqual(pbiFormatRemainder(ONE_SCENARIO, requirements), [
    "R-3 requirement states no SHALL or MUST",
    "R-4 requirement states no SHALL or MUST",
  ]);
});

test("reports an acceptance checkbox that is not one named WHEN/THEN scenario", () => {
  const body = criteria(
    "AC-1 (R-1) Named: WHEN a THEN b",
    "AC-2 (R-1) The hand grows",
    "AC-3 (R-1): WHEN a THEN b",
    "AC-4 (R-1) Lowercase: when a then b",
    "AC-5 No citation: WHEN a THEN b",
    "AC-6 (R-1) Given form: GIVEN a WHEN b THEN c",
  );
  assert.deepEqual(pbiFormatRemainder(body, null), [
    `AC-2 ${NOT_A_SCENARIO}`,
    `AC-3 ${NOT_A_SCENARIO}`,
    `AC-4 ${NOT_A_SCENARIO}`,
    `AC-6 ${NOT_A_SCENARIO}`,
  ]);
});

test("reads THEN on an indented continuation line as part of its checkbox", () => {
  const body = criteria("AC-1 (R-1) Wrapped: WHEN a draw happens\n  THEN the hand grows");
  assert.deepEqual(pbiFormatRemainder(body, null), []);
});

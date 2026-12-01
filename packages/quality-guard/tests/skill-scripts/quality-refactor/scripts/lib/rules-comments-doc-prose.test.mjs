import assert from "node:assert/strict";
import { test } from "node:test";
import { scan } from "./rules-comments-test-support.mjs";

// comment-bloat weighs the lines that hold words. Delimiter and markup lines
// are format, so the same prose weighs the same in every comment style.

const documented = (doc, member) =>
  [
    "public sealed class Fluid",
    "{",
    ...doc.map((line) => `    /// ${line}`),
    `    ${member}`,
    "}",
  ].join("\n");

test("comment-bloat: XML doc tags around four prose lines are quiet", () => {
  const code = documented(
    [
      "<summary>",
      "The fluid in lower case words, for the interface.",
      "The tank farm shows it under each tank.",
      "</summary>",
      '<param name="upper">Whether to capitalise it.</param>',
      "<returns>The display name.</returns>",
    ],
    "public string Name(bool upper) => upper ? _id.ToUpper() : _id;",
  );
  assert.deepEqual(scan("cs", code, "comment-bloat"), []);
});

test("comment-bloat: JSDoc around four prose lines is quiet", () => {
  const code = [
    "/**",
    " * Parse the header line of a report.",
    " * The header names the scanner version.",
    " * A missing header means an old report.",
    " * Old reports are read as version one.",
    " */",
    "export const parseHeader = (line) => line.split(' ')[1];",
  ].join("\n");
  assert.deepEqual(scan("ts", code, "comment-bloat"), []);
});

test("comment-bloat: five XML doc prose lines over one line report", () => {
  const code = documented(
    [
      "<summary>",
      "The fluid in lower case words, for the interface.",
      "The tank farm shows it under each tank.",
      "It was hardcoded once, which broke the drain kit.",
      "The drain kit now reads it from the data file.",
      "That file lists every fluid the yard knows.",
      "</summary>",
    ],
    "public string Name() => _id;",
  );
  const found = scan("cs", code, "comment-bloat");
  assert.equal(found.length, 1);
  assert.match(found[0].message, /^5-line comment over 1 line/);
});

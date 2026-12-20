import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizePath, termMatchers } from "./owner-terms.mjs";

const HANDOFF = "skills/next-ticket/scripts/handoff-evidence-problems.mjs";
const HANDOFF_FILE = `plugins/dod-guard/${HANDOFF}`;

// Whether an issue text lists the one planned term, as the owner search normalizes the text first.
const finds = (text, term, files) => termMatchers([term], files)[0].matches(normalizePath(text));

test("a file name matches whole, in any case, with or without a line number", () => {
  const cites = (text) => finds(text, HANDOFF, [HANDOFF_FILE]);
  assert.equal(cites("Edit Handoff-Evidence-Problems.MJS:95"), true);
  assert.equal(cites("(handoff-evidence-problems.mjs)."), true);
  assert.equal(cites("Edit old-handoff-evidence-problems.mjs"), false);
  assert.equal(cites("Edit handoff-evidence-problems.mjs.bak"), false);
  assert.equal(cites("Edit handoff-evidence-problems.mjsx"), false);
});

test("a file name written with another folder in front is a different file", () => {
  const cites = (text) => finds(text, HANDOFF, [HANDOFF_FILE]);
  assert.equal(cites("Edit lib/handoff-evidence-problems.mjs"), false);
  assert.equal(cites("Edit a\\handoff-evidence-problems.mjs"), false);
  assert.equal(cites("Edit scripts/handoff-evidence-problems.mjs"), true);
});

test("a planned file whose name another file already has is not searched by name alone", () => {
  const files = ["plugins/dod-guard/lib/handoff-evidence-problems.mjs"];
  assert.equal(finds("See handoff-evidence-problems.mjs.", HANDOFF, files), false);
});

test("a planned file counts as the file that has its name, whether the listing gives a longer or shorter path", () => {
  assert.equal(finds("See handoff-evidence-problems.mjs.", HANDOFF, [HANDOFF]), true);
  assert.equal(finds("See handoff-evidence-problems.mjs.", HANDOFF_FILE, [HANDOFF]), true);
});

test("a name that two files have is not searched alone, even when both end with the planned path", () => {
  const text = "See command-composition.md.";
  const planned = "docs/command-composition.md";
  const exactAndLonger = [planned, `plugins/dod-guard/${planned}`];
  const twoLonger = [`a/${planned}`, `b/${planned}`];
  assert.equal(finds(text, planned, exactAndLonger), false);
  assert.equal(finds(text, planned, twoLonger), false);
  assert.equal(finds(text, planned, [`a/${planned}`]), true);
});

test("a folder, an extensionless name and a one-part term are not searched by name alone", () => {
  const files = [HANDOFF_FILE];
  const text = "Also the lib folder, a Makefile and release.mjs.";
  assert.equal(finds(text, "src/lib", files), false);
  assert.equal(finds(text, "tools/lib/", files), false);
  assert.equal(finds(text, "build/Makefile", files), false);
  assert.equal(finds(text, "tools/release.mjs", files), true);
  assert.equal(finds("a release.mjs", "release.mjs", files), true);
});

test("a name with regular expression characters matches only itself", () => {
  const files = ["x/b+c(1).mjs"];
  assert.equal(finds("Edit b+c(1).mjs", "x/b+c(1).mjs", files), true);
  assert.equal(finds("Edit bbc1.mjs", "x/b+c(1).mjs", files), false);
});

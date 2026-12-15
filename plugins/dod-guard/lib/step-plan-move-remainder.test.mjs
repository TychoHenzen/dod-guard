import assert from "node:assert/strict";
import test from "node:test";
import { parseStepPlans } from "./step-plan-parse.mjs";
import { proxyRemainder } from "./step-plan-proxy.mjs";

const FENCE = "```";
const remainder = (files, ...commands) => {
  const lines = ["## Step plan: T1", "Commit: refactor: move a (#1)", ...files, `${FENCE}bash`, ...commands, FENCE];
  return proxyRemainder(parseStepPlans(lines.join("\n")));
};
const MOVE = "git mv lib/a.mjs lib/c.mjs";
const lacks = (file) => `step plan T1 moves lib/a.mjs to lib/c.mjs with git mv, but no File line names ${file}`;

test("names the new path when only the old one has a File line", () => {
  assert.deepEqual(remainder(["File: lib/a.mjs"], MOVE), [lacks("lib/c.mjs")]);
});

test("names the old path when only the new one has a File line", () => {
  assert.deepEqual(remainder(["File: lib/c.mjs"], MOVE), [lacks("lib/a.mjs")]);
});

test("names both paths, old first, when neither has a File line", () => {
  assert.deepEqual(remainder(["File: lib/x.mjs"], MOVE), [lacks("lib/a.mjs"), lacks("lib/c.mjs")]);
});

test("passes a plan that names both sides", () => {
  assert.deepEqual(remainder(["File: lib/a.mjs", "File: lib/c.mjs"], MOVE), []);
});

test("passes a moved folder named by its files", () => {
  const files = ["File: old/x.mjs", "File: new/x.mjs"];
  assert.deepEqual(remainder(files, "git mv old new"), []);
  assert.deepEqual(remainder(files, "git mv old/ new"), []);
});

test("checks each source moved into a folder", () => {
  const files = ["File: lib/a.mjs", "File: lib/b.mjs", "File: dest/a.mjs"];
  assert.deepEqual(remainder(files, "git mv lib/a.mjs lib/b.mjs dest/"), [
    "step plan T1 moves lib/b.mjs to dest/b.mjs with git mv, but no File line names dest/b.mjs",
  ]);
});

test("asks for the file inside the folder when one file moves into an existing folder", () => {
  const files = ["File: src/a.mjs", "File: lib/index.mjs"];
  const command = "git mv src/a.mjs lib";
  assert.deepEqual(remainder(files, command), [
    "step plan T1 moves src/a.mjs to lib with git mv, but no File line names lib/a.mjs",
  ]);
  assert.deepEqual(remainder([...files, "File: lib/a.mjs"], command), []);
});

test("asks for the file at the root when one file moves to .", () => {
  const files = ["File: sub/a.mjs", "File: package.json"];
  const command = "git mv sub/a.mjs .";
  assert.deepEqual(remainder(files, command), [
    "step plan T1 moves sub/a.mjs to a.mjs with git mv, but no File line names a.mjs",
  ]);
  assert.deepEqual(remainder([...files, "File: a.mjs"], command), []);
});

test("adds nothing for a created file or a move it cannot read", () => {
  const commands = ['git mv "$f" dest/', "git mv -n a b", "git mv *.mjs dest/"];
  assert.deepEqual(remainder(["File: lib/new.mjs"], ...commands), []);
});

const CUT_AT_SPACE = /^step plan T1 has a File line with text after its path;.*: File: docs\/new name\.md$/u;
const SPACED = 'git mv "docs/old name.md" docs/new-name.md';
const spacedLacks = (file) =>
  `step plan T1 moves "docs/old name.md" to docs/new-name.md with git mv, but no File line names ${file}`;

test("E3: a quoted move of a path with a space names the old path in quotes until a File line has it", () => {
  assert.deepEqual(remainder(["File: docs/new-name.md"], SPACED), [spacedLacks('"docs/old name.md"')]);
  assert.deepEqual(remainder(['File: "docs/old name.md"', "File: docs/new-name.md"], SPACED), []);
  assert.deepEqual(remainder(["File: `docs/old name.md`", "File: docs/new-name.md"], SPACED), []);
});

test("E3: the new path with a space needs a File line too, and an unquoted File line does not name it", () => {
  const command = 'git mv docs/old.md "docs/new name.md"';
  const lacksNew =
    'step plan T1 moves docs/old.md to "docs/new name.md" with git mv, but no File line names "docs/new name.md"';

  assert.deepEqual(remainder(["File: docs/old.md"], command), [lacksNew]);
  // The unquoted line is cut at the space, so it names docs/new and not the file the move creates.
  const unquoted = remainder(["File: docs/old.md", "File: docs/new name.md"], command);
  assert.equal(unquoted.length, 2);
  assert.match(unquoted[0], CUT_AT_SPACE);
  assert.equal(unquoted[1], lacksNew);
  assert.deepEqual(remainder(["File: docs/old.md", 'File: "docs/new name.md"'], command), []);
});

test("E3: a move whose space a backslash escapes stays unread", () => {
  assert.deepEqual(remainder(["File: docs/new-name.md"], "git mv docs/old\\ name.md docs/new-name.md"), []);
});

// biome-ignore-all lint/correctness/noNodejsModules: node:test and node:assert are the test harness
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

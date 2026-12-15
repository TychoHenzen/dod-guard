import assert from "node:assert/strict";
import test from "node:test";
import { errorsOf, filesOf, plansOf } from "./harness/step-plan-lines.mjs";
import { readFileLine } from "./step-plan-file-line.mjs";
import { driftRemainder, proxyRemainder } from "./step-plan-proxy.mjs";

test("Keeps: a path with no space names the same file, also with a note in parentheses after it", () => {
  const lines = [
    "File: lib/a.mjs",
    "File: lib/b.mjs (created by this step)",
    "File:lib/c.mjs",
    "File:   lib/d.mjs   ",
    "  File: lib/e.mjs(new)",
    "File: lib/f.mjs:",
  ];

  assert.deepEqual(filesOf(...lines), [
    "lib/a.mjs",
    "lib/b.mjs",
    "lib/c.mjs",
    "lib/d.mjs",
    "lib/e.mjs(new)",
    "lib/f.mjs:",
  ]);
  assert.deepEqual(errorsOf(...lines), []);
});

test("Keeps: a path with backslashes or a leading ./ is read as the same file", () => {
  const lines = [".\\lib\\a.mjs", "./lib/b.mjs", "lib\\c.mjs", ".\\lib\\d.mjs (note)"].map((path) => `File: ${path}`);

  assert.deepEqual(filesOf(...lines), ["lib/a.mjs", "lib/b.mjs", "lib/c.mjs", "lib/d.mjs"]);
});

test("Keeps: a File line behind a bullet or a number is refused, and a bare File: line is no File line", () => {
  const reason = "has a bulleted File or Proxy check line; write it with no bullet or number";
  const [plan] = plansOf("- File: lib/a.mjs", '1. File: "my tools/b.mjs"', "File:", "File:   ");

  assert.deepEqual(plan.errors, [
    `step plan T1 ${reason}: - File: lib/a.mjs`,
    `step plan T1 ${reason}: 1. File: "my tools/b.mjs"`,
  ]);
  assert.deepEqual(plan.files, []);
  assert.equal(readFileLine("File:"), null);
  assert.equal(readFileLine("Files: lib/a.mjs"), null);
});

test("Keeps: a plan posted earlier with a note outside parentheses names the same file for next-ticket", () => {
  const [plan] = plansOf("File: lib/a.mjs section 3", "File: docs/old name.md");
  const lost = { ...plan, lost: [] };

  assert.deepEqual(plan.files, ["lib/a.mjs", "docs/old"]);
  assert.deepEqual(driftRemainder([lost]), []);
  assert.equal(proxyRemainder([lost]).filter((line) => line.includes("has a File line")).length, 2);
});

import assert from "node:assert/strict";
import test from "node:test";
import { readFileLine } from "./step-plan-file-line.mjs";
import { parseStepPlans } from "./step-plan-parse.mjs";
import { driftRemainder, proxyRemainder } from "./step-plan-proxy.mjs";

const plansOf = (...lines) => parseStepPlans(["## Step plan: T1", "Commit: fix: a (#1)", ...lines].join("\n"));
const filesOf = (...lines) => plansOf(...lines)[0].files;
const errorsOf = (...lines) => plansOf(...lines)[0].errors;
const SPELLING =
  "put a path that holds a space in double quotes or backticks, and a note after a plain path in parentheses";

test("E1: a path in double quotes or backticks keeps its space, and any note may follow it", () => {
  const lines = [
    'File: "my tools/a.mjs"',
    "File: `my tools/b.mjs`",
    'File: "my tools/c.mjs" - created by this step',
    "File: `my tools/d.mjs` (new)",
    'File: "my tools\\e.mjs"',
    'File: "./my tools/f.mjs"',
    'File: "lib/plain.mjs"',
  ];

  assert.deepEqual(filesOf(...lines), [
    "my tools/a.mjs",
    "my tools/b.mjs",
    "my tools/c.mjs",
    "my tools/d.mjs",
    "my tools/e.mjs",
    "my tools/f.mjs",
    "lib/plain.mjs",
  ]);
  assert.deepEqual(errorsOf(...lines), []);
});

test("E4: a path with a space and no quotes is reported with the line, and still names its first word", () => {
  const [plan] = plansOf("File: docs/old name.md");

  assert.deepEqual(plan.errors, [
    `step plan T1 has a File line with text after its path; ${SPELLING}: File: docs/old name.md`,
  ]);
  assert.deepEqual(plan.files, ["docs/old"]);
});

test("E4: any text after a plain path that is not a parenthesized note is reported, including a second file", () => {
  const lines = [
    "File: docs/a.md and b.md",
    "File: docs/a.md section 3",
    "File: docs/a.md - new",
    "File: docs/a.md, docs/b.md",
  ];

  assert.deepEqual(
    errorsOf(...lines),
    lines.map((line) => `step plan T1 has a File line with text after its path; ${SPELLING}: ${line}`),
  );
  assert.deepEqual(filesOf(...lines), ["docs/a.md", "docs/a.md", "docs/a.md", "docs/a.md,"]);
});

test("E5: a quoted path whose closing mark is missing is reported with the line and names no file", () => {
  const [plan] = plansOf('File: "docs/old name.md', "File: `docs/old name.md", 'File: "docs/a.md');

  assert.deepEqual(plan.errors, [
    'step plan T1 has a File line whose closing mark is missing; end the path with a double quote: File: "docs/old name.md',
    "step plan T1 has a File line whose closing mark is missing; end the path with a backtick: File: `docs/old name.md",
    'step plan T1 has a File line whose closing mark is missing; end the path with a double quote: File: "docs/a.md',
  ]);
  assert.deepEqual(plan.files, []);
});

test("a quoted path with nothing between the quotes is reported and names no file", () => {
  const [plan] = plansOf('File: ""', "File: `  `");

  assert.deepEqual(plan.errors, [
    'step plan T1 has a File line whose quotes hold no path; write the path between them: File: ""',
    "step plan T1 has a File line whose quotes hold no path; write the path between them: File: `  `",
  ]);
  assert.deepEqual(plan.files, []);
});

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

test("Keeps: a plan posted earlier with a note outside parentheses names the same file for the start-time check", () => {
  const [plan] = plansOf("File: lib/a.mjs section 3", "File: docs/old name.md");
  const lost = { ...plan, lost: [] };

  assert.deepEqual(plan.files, ["lib/a.mjs", "docs/old"]);
  assert.deepEqual(driftRemainder([lost]), []);
  assert.equal(proxyRemainder([lost]).filter((line) => line.includes("has a File line")).length, 2);
});

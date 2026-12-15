import assert from "node:assert/strict";
import test from "node:test";
import { errorsOf, filesOf, plansOf } from "./harness/step-plan-lines.mjs";
import { spelledPath } from "./step-plan-file-line.mjs";

const MISSING_MARK = "step plan T1 has a File line whose closing mark is missing; end the path with a";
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
    `${MISSING_MARK} double quote: File: "docs/old name.md`,
    `${MISSING_MARK} backtick: File: \`docs/old name.md`,
    `${MISSING_MARK} double quote: File: "docs/a.md`,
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

test("spells a path with a space in double quotes, the way a File line must write it, and others as they are", () => {
  assert.equal(spelledPath("docs/old name.md"), '"docs/old name.md"');
  assert.equal(spelledPath("docs/old.md"), "docs/old.md");
});

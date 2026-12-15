import assert from "node:assert/strict";
import test from "node:test";
import { movesOf } from "./step-plan-moves.mjs";
import { parseStepPlans } from "./step-plan-parse.mjs";

const FENCE = "```";
const move = (from, to) => ({ from, to });
// Pairs each line with what was read from it, so a failed comparison names the line.
const readAll = (cases) => cases.map(([line]) => [line, movesOf(line)]);

test("reads the old and new path of a git mv in command position", () => {
  const cases = [
    ["git mv lib/a.mjs lib/b.mjs", [move("lib/a.mjs", "lib/b.mjs")]],
    ["$ git mv -v -f a.mjs b.mjs && git status", [move("a.mjs", "b.mjs")]],
    ["ls repo; git mv -- a.mjs b.mjs # note", [move("a.mjs", "b.mjs")]],
    ["git mv -f -- -n.mjs b.mjs", [move("-n.mjs", "b.mjs")]],
    ["git mv \"app/(site)/a.mjs\" 'b.mjs'", [move("app/(site)/a.mjs", "b.mjs")]],
    ['echo "a # b" && git mv a.mjs b#1.mjs', [move("a.mjs", "b#1.mjs")]],
    ["git mv a.mjs b.mjs && git mv c.mjs d.mjs", [move("a.mjs", "b.mjs"), move("c.mjs", "d.mjs")]],
    ["git mv a.mjs b.mjs 2>/dev/null || true", [move("a.mjs", "b.mjs")]],
    ["git mv a.mjs b.mjs > move.log 2>&1", [move("a.mjs", "b.mjs")]],
  ];

  assert.deepEqual(readAll(cases), cases);
});

test("E3: reads a path that holds a space when it stands in double or single quotes", () => {
  const cases = [
    ['git mv "docs/old name.md" docs/new-name.md', [move("docs/old name.md", "docs/new-name.md")]],
    ["git mv 'docs/old name.md' 'docs/new name.md'", [move("docs/old name.md", "docs/new name.md")]],
    ['git mv -f -- "my tools\\a.mjs" lib/', [move("my tools\\a.mjs", "lib/a.mjs")]],
    ['git mv a.mjs b.mjs "my tools/"', [move("a.mjs", "my tools/a.mjs"), move("b.mjs", "my tools/b.mjs")]],
    ['git mv "a b.mjs" "c d.mjs" && git mv e.mjs f.mjs', [move("a b.mjs", "c d.mjs"), move("e.mjs", "f.mjs")]],
  ];

  assert.deepEqual(readAll(cases), cases);
});

test("moves into a folder given several sources, a trailing slash or a dot", () => {
  const cases = [
    ["git mv a.mjs b.mjs dest/", [move("a.mjs", "dest/a.mjs"), move("b.mjs", "dest/b.mjs")]],
    ["git mv a.mjs dest/", [move("a.mjs", "dest/a.mjs")]],
    ["git mv src\\a.mjs dest\\", [move("src\\a.mjs", "dest/a.mjs")]],
    ["git mv sub/a.mjs .", [move("sub/a.mjs", "./a.mjs")]],
  ];

  assert.deepEqual(readAll(cases), cases);
});

test("reads nothing from a dry run, a variable or glob, one operand, or text that only names git mv", () => {
  const cases = [
    "git mv -n a b",
    "git mv --dry-run a b",
    'git mv "$f" dest/',
    "git mv *.mjs dest/",
    "git mv a",
    "git mv a.mjs \\",
    'echo "git mv a b"',
  ].map((line) => [line, []]);

  assert.deepEqual(readAll(cases), cases);
});

test("parseStepPlans records each git mv of a shell fence, normalized, and ignores other fences", () => {
  const text = [
    "## Step plan: T1",
    "File: a.mjs",
    `${FENCE}bash`,
    "git mv .\\lib\\a.mjs lib/b.mjs",
    FENCE,
    `${FENCE}js`,
    "git mv c.mjs d.mjs",
    FENCE,
  ].join("\n");

  assert.deepEqual(parseStepPlans(text)[0].moves, [move("lib/a.mjs", "lib/b.mjs")]);
});

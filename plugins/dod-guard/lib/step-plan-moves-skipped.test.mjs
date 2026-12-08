// biome-ignore-all lint/correctness/noNodejsModules: node:test and node:assert are the test harness
import assert from "node:assert/strict";
import test from "node:test";
import { movesOf } from "./step-plan-moves.mjs";
import { parseStepPlans } from "./step-plan-parse.mjs";

const FENCE = "```";
// Pairs each line with what was read from it, so a failed comparison names the line.
const readAll = (lines) => lines.map((line) => [line, movesOf(line)]);
const noneRead = (lines) => lines.map((line) => [line, []]);

test("reads nothing from a cmd variable or continuation, or a path with a space", () => {
  const lines = [
    "git mv %SRC% dest/",
    "git mv !SRC! dest/",
    "git mv a.mjs ^",
    'git mv "docs/old name.md" docs/new.md',
    "git mv docs/my\\ file.md docs/new.md",
  ];

  assert.deepEqual(readAll(lines), noneRead(lines));
});

test("reads nothing from a comment or a string", () => {
  const lines = [
    "# Rename it (git mv keeps history)",
    "ls # then; git mv a b",
    "REM Rename it (git mv keeps history)",
    "  @rem then && git mv a b",
    ":: Rename it (git mv keeps history)",
    'echo "rename; git mv a b"',
    "echo 'rename && git mv a b'",
  ];

  assert.deepEqual(readAll(lines), noneRead(lines));
});

test("reads nothing after a change of folder", () => {
  const lines = [
    "cd plugins/dod-guard && git mv lib/a.mjs lib/b.mjs",
    "(cd lib; git mv a.mjs b.mjs)",
    "if true; then cd lib; git mv a.mjs b.mjs; fi",
    "pushd lib && git mv a.mjs b.mjs",
    "Set-Location lib; git mv a.mjs b.mjs",
  ];

  assert.deepEqual(readAll(lines), noneRead(lines));
});

test("carries an open quote and a change of folder to the later lines of one fence only", () => {
  const fenced = (...lines) => [`${FENCE}bash`, ...lines, FENCE];
  const text = [
    "## Step plan: T1",
    ...fenced('node -e "', "  run(); git mv in.mjs string.mjs", '" && git mv a.mjs b.mjs'),
    ...fenced("cd lib", "git mv c.mjs d.mjs"),
    ...fenced("git mv e.mjs f.mjs"),
  ].join("\n");
  const move = (from, to) => ({ from, to });

  assert.deepEqual(parseStepPlans(text)[0].moves, [move("a.mjs", "b.mjs"), move("e.mjs", "f.mjs")]);
});

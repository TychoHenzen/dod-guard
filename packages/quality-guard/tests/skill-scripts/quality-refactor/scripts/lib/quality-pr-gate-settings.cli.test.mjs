// A pull request is judged by the limits its merge base already had. Each case
// changes a width config in the pull request itself and checks that the gate
// still judges at the merge base's width of 120.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { lineOf } from "./formatter-width-test-support.mjs";
import { pullRequest, runGate } from "./quality-pr-gate-cli-test-support.mjs";

const SHORT = "x();";
const EDITORCONFIG = ".editorconfig";
const BASE_WIDTH = 120;
const RAISED_WIDTH = 400;
// Biome rejects a lineWidth above 320, and the scanner reads such a config as
// unusable and falls back, so 300 is the widest width that can decide here.
const BIOME_WIDTH = 300;
const NEW_LINE = 200;
const OLD_LINE = 150;
const editorconfigAt = (width) =>
  `root = true\n\n[*]\nmax_line_length = ${width}\n`;
const WIDTH_BASE = editorconfigAt(BASE_WIDTH);
const WIDTH_RAISED = editorconfigAt(RAISED_WIDTH);
const NEW_LONG_LINE =
  /src\/app\.mjs:2 line-length: line is 200 chars \(width 120\)/;
const OLD_LONG_LINE = /line is 150 chars \(width 120\)/;
const REMOVED = /removed by this pull request/;
const ONE_REMOVED = /removed by this pull request \(1\)/;
const reportText = (path) => readFileSync(path, "utf8");

function newLongLine(t, headConfig) {
  return pullRequest(t, {
    base: { [EDITORCONFIG]: WIDTH_BASE, "src/app.mjs": `${SHORT}\n` },
    head: { ...headConfig, "src/app.mjs": `${SHORT}\n${lineOf(NEW_LINE)}\n` },
  });
}

test("raising max_line_length in the pull request does not let a new long line through", (t) => {
  const result = runGate(newLongLine(t, { [EDITORCONFIG]: WIDTH_RAISED }));
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, NEW_LONG_LINE);
});

test("adding a biome.json in the pull request does not let a new long line through", (t) => {
  const biome = { formatter: { lineWidth: BIOME_WIDTH } };
  const result = runGate(newLongLine(t, { "biome.json": biome }));
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, NEW_LONG_LINE);
});

// The long line is already in the base and the head leaves it alone, so only
// the width could make it disappear from the head scan.
function untouchedLongLine(t, headConfig) {
  const body = (changed) => `${SHORT}\n${lineOf(OLD_LINE)}\n${changed}\n`;
  return pullRequest(t, {
    base: { [EDITORCONFIG]: WIDTH_BASE, "src/old.mjs": body("y();") },
    head: { ...headConfig, "src/old.mjs": body("z();") },
  });
}

test("raising max_line_length in the pull request does not pay the cleanup quota", (t) => {
  const repo = untouchedLongLine(t, { [EDITORCONFIG]: WIDTH_RAISED });
  const result = runGate(repo, "--fix-medium-high=1");
  assert.equal(result.status, 1, result.stderr);
  const report = reportText(result.report);
  assert.doesNotMatch(report, REMOVED);
  assert.match(report, OLD_LONG_LINE);
});

test("removing the long line still pays the cleanup quota after the width is raised", (t) => {
  const repo = pullRequest(t, {
    base: {
      [EDITORCONFIG]: WIDTH_BASE,
      "src/old.mjs": `${lineOf(OLD_LINE)}\n`,
    },
    head: { [EDITORCONFIG]: WIDTH_RAISED, "src/old.mjs": `${SHORT}\n` },
  });
  const result = runGate(repo, "--fix-medium-high=1");
  assert.equal(result.status, 0, result.stderr);
  assert.match(reportText(result.report), ONE_REMOVED);
});

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pkg } from "./harness/mutation-fakes.mjs";
import { mutatedRepository, run, write } from "./harness/mutation-repository.mjs";

const survivorsDir = ".data/micro-mutations/survivors";
const focusReport = "packages+code-explorer+src+focus.json";

function savedReport(root, name) {
  return JSON.parse(readFileSync(path.join(root, survivorsDir, name), "utf-8"));
}

test("micro-mutations mutates the compiled copy that the package tests import", (t) => {
  const root = mutatedRepository(t);

  const call = JSON.parse(readFileSync(path.join(root, "stryker-call.json"), "utf-8"));
  assert.deepEqual(call, {
    mutate: `${pkg}/dist-test/src/focus.js`,
    testFiles: [`${pkg}/dist-test/tests/**/*.test.js`],
    prepared: true,
  });
  // The browser bundle's source is left out because the config excludes its copy.
  const state = JSON.parse(readFileSync(path.join(root, ".data/micro-mutations/state.json"), "utf-8"));
  assert.deepEqual(Object.keys(state.files), [`${pkg}/src/focus.ts`]);
  assert.equal(state.files[`${pkg}/src/focus.ts`].last_result.status, "ok");
});

test("mutation-queue names a survivor's source line and the file's test", (t) => {
  const root = mutatedRepository(t);

  const table = run(root, "scripts/mutation-queue.mjs");

  assert.match(table, /lines: 9 \(1\)/);
  assert.match(table, /test: packages\/code-explorer\/tests\/src\/focus\.test\.ts/);
  assert.doesNotMatch(table, /NO TEST FILE|STALE/);
});

test("mutation-queue names a test that imports a source of another name", (t) => {
  const root = mutatedRepository(t);
  write(root, `${pkg}/tests/src/focus-runtime.test.ts`, 'import "../../src/focus.js";\n');

  assert.match(run(root, "scripts/mutation-queue.mjs"), /test: .*\/tests\/src\/focus-runtime\.test\.ts/);
});

test("an unreadable source map keeps the run and its survivors", (t) => {
  const root = mutatedRepository(t);
  write(root, "map-override", "not json");

  const output = run(root, "scripts/micro-mutations.mjs", "--all");

  assert.match(output, /unreadable source map .*focus\.js\.map/);
  assert.equal(savedReport(root, focusReport).survivors.length, 1);
  assert.match(run(root, "scripts/mutation-queue.mjs"), /STALE/);
});

test("two sources of one name keep their own reports and replace the old one", (t) => {
  const root = mutatedRepository(t);
  write(root, `${pkg}/src/other/focus.ts`, "export {};\n");
  write(root, `${survivorsDir}/focus.json`, JSON.stringify({ source: `${pkg}/src/focus.ts` }));
  execFileSync("git", ["add", "packages"], { cwd: root, stdio: "pipe" });

  run(root, "scripts/micro-mutations.mjs", "--all");

  const twinReport = "packages+code-explorer+src+other+focus.json";
  assert.deepEqual(readdirSync(path.join(root, survivorsDir)).sort(), [focusReport, twinReport]);
});

test("a run that kills every mutant removes the file's earlier report", (t) => {
  const root = mutatedRepository(t);
  write(root, "all-killed", "");

  run(root, "scripts/micro-mutations.mjs", "--all");

  assert.deepEqual(readdirSync(path.join(root, survivorsDir)), []);
});

test("mutation-queue lists no line from a report without the format number", (t) => {
  const root = mutatedRepository(t);
  const { format, ...older } = savedReport(root, focusReport);

  write(root, `${survivorsDir}/${focusReport}`, JSON.stringify(older));

  const table = run(root, "scripts/mutation-queue.mjs");

  assert.match(table, /STALE/);
  assert.doesNotMatch(table, /lines:/);
});

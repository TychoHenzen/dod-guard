import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { mutatedRepository, pkg, run } from "./harness/mutation-repository.mjs";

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

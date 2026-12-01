import assert from "node:assert/strict";
import test from "node:test";
import { ACCEPTANCE_MATRIX_PATHS, pathErrors } from "./matrix-path-coverage.mjs";

const rowsFor = (paths) => paths.map((path, index) => ({ index, path }));

test("one row cannot cover several mandatory paths", () => {
  const errors = pathErrors(
    rowsFor(["identity, interactive control, browser/e2e, data/error, recovery"]),
    ACCEPTANCE_MATRIX_PATHS,
  );

  assert.equal(errors.length, ACCEPTANCE_MATRIX_PATHS.length - 1);
  assert.ok(errors.every((error) => error.startsWith("missing acceptance row for ")));
});

test("aliases and spacing match each required path", () => {
  const rows = rowsFor(["Auth", "zoom  control", "end-to-end", "error boundary", "retry"]);

  assert.deepEqual(pathErrors(rows, ACCEPTANCE_MATRIX_PATHS), []);
});

test("a row with no path covers nothing", () => {
  assert.deepEqual(pathErrors([{ index: 0, path: null }], ["recovery"]), ["missing acceptance row for recovery"]);
});

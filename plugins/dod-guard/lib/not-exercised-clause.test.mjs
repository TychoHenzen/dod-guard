import assert from "node:assert/strict";
import test from "node:test";
import { validateAcceptanceMatrix } from "./acceptance-matrix.mjs";
import { ACCEPTANCE_MATRIX_PATHS } from "./matrix-path-coverage.mjs";

const HEAD = "abc1234";
const CLAUSE = "the 120-second stop was reached";
const SHAPE = "row-1 notExercised must be a non-empty list of clause texts";
const NOT_A_TEXT = 3;

function refusal(status) {
  return `row-1 records a clause that was not exercised, so its status cannot be ${status}; write unverified`;
}

function rows(first) {
  return ACCEPTANCE_MATRIX_PATHS.map((path, index) => {
    const n = index + 1;
    const row = {
      id: `row-${n}`,
      contract: `AC-${n}`,
      path,
      proof: `proof-${n}`,
      expected: `expected-${n}`,
      observed: `observed-${n}`,
      status: "pass",
      evidence: `ev-${n}`,
      headSha: HEAD,
    };
    if (n === 1) {
      return { ...row, ...first };
    }
    return row;
  });
}

function observed(first) {
  return validateAcceptanceMatrix({ matrix: rows(first), headSha: HEAD }).errors;
}

test("a fully observed pass row has no error", () => {
  assert.deepEqual(observed({}), []);
});

test("a pass row that records an unexercised clause is refused", () => {
  assert.deepEqual(observed({ notExercised: [CLAUSE] }), [refusal("pass")]);
});

test("an inapplicable row cannot record one", () => {
  const row = { status: "inapplicable", reason: "none", notExercised: [CLAUSE] };
  assert.deepEqual(observed(row), [refusal("inapplicable")]);
});

test("an unverified or failed row may record one and stops on its status only", () => {
  for (const status of ["unverified", "failed"]) {
    assert.deepEqual(observed({ status, notExercised: [CLAUSE] }), [`row-1 has non-passing status ${status}`]);
  }
});

test("the list must be non-empty text", () => {
  for (const value of [[], [""], ["  "], [NOT_A_TEXT], "text", null, {}]) {
    assert.deepEqual(observed({ notExercised: value }), [SHAPE]);
  }
});

test("validation keeps the list on the normalized row", () => {
  const matrix = rows({ status: "unverified", notExercised: [CLAUSE] });
  const result = validateAcceptanceMatrix({ matrix, headSha: HEAD });
  assert.deepEqual(result.rows[0].notExercised, [CLAUSE]);
});

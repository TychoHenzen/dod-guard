import assert from "node:assert/strict";
import test from "node:test";
import { validateAcceptanceMatrix } from "./acceptance-matrix.mjs";
import { ACCEPTANCE_MATRIX_STATUSES } from "./matrix-observed-status.mjs";
import { ACCEPTANCE_MATRIX_PATHS } from "./matrix-path-coverage.mjs";

const HEAD_SHA = "abc1234";

function row(path, index) {
  return {
    id: `row-${index}`,
    contract: index === 1 ? "AC-1" : `path-${index}`,
    path,
    proof: `proof-${index}`,
    expected: `expected-${index}`,
    observed: `observed-${index}`,
    status: "pass",
    evidence: `evidence-${index}`,
    headSha: HEAD_SHA,
  };
}

function completeRows() {
  return ACCEPTANCE_MATRIX_PATHS.map((path, index) => row(path, index + 1));
}

function validateObserved(matrix, requiredContracts = []) {
  return validateAcceptanceMatrix({ matrix, headSha: HEAD_SHA, requiredContracts });
}

test("acceptance matrix accepts complete evidence for every required path and contract", () => {
  const result = validateObserved(completeRows(), ["AC-1"]);

  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
});

test("inapplicable paths require an explicit reason and remain valid", () => {
  const reason = "This command-line PBI has no browser or end-to-end surface.";
  const matrix = completeRows().map((entry, index) =>
    index === 2 ? { ...entry, status: "inapplicable", reason } : entry,
  );

  const result = validateObserved(matrix);

  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
});

test("missing, non-passing, and stale rows fail closed", () => {
  const matrix = completeRows()
    .filter((entry) => entry.path !== "recovery")
    .map((entry) => (entry.path === "data/error" ? { ...entry, status: "unverified" } : entry))
    .map((entry) => (entry.path === "browser/e2e" ? { ...entry, headSha: "old-head" } : entry));

  const result = validateObserved(matrix, ["AC-1", "AC-missing"]);

  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes("non-passing status unverified")));
  assert.ok(result.errors.some((error) => error.includes("expected abc1234")));
  assert.ok(result.errors.some((error) => error.includes("missing acceptance row for recovery")));
  assert.ok(result.errors.some((error) => error.includes("missing passing acceptance row for AC-missing")));
});

test("requires an independently fetched head instead of trusting matrix-owned metadata", () => {
  const result = validateAcceptanceMatrix({ matrix: { headSha: HEAD_SHA, rows: completeRows() } });

  assert.equal(result.valid, false);
  assert.equal(result.headSha, null);
  assert.ok(result.errors.includes("acceptance matrix needs an independently fetched current pushed head SHA"));
});

test("requires a passing row for every acceptance contract", () => {
  const matrix = completeRows().map((entry, index) =>
    index === 0 ? { ...entry, status: "inapplicable", reason: "No separate identity surface exists." } : entry,
  );
  const result = validateObserved(matrix, ["AC-1"]);

  assert.equal(result.valid, false);
  assert.ok(result.errors.includes("missing passing acceptance row for AC-1"));
});

test("failed and blocked statuses cannot masquerade as acceptance", () => {
  for (const status of ["failed", "blocked"]) {
    const result = validateObserved(
      completeRows().map((entry) => (entry.path === "recovery" ? { ...entry, status } : entry)),
    );

    assert.equal(result.valid, false);
    assert.ok(result.errors.some((error) => error.includes(`non-passing status ${status}`)));
  }
});

test("matrix statuses stay behavior-oriented rather than numeric quality gates", () => {
  assert.deepEqual(ACCEPTANCE_MATRIX_STATUSES, ["pass", "unverified", "failed", "blocked", "inapplicable"]);
  const result = validateObserved(completeRows().map((entry) => ({ ...entry, coverage: 100 })));
  assert.equal(result.valid, true);
  assert.ok(result.rows.every((entry) => entry.status === "pass"));
});

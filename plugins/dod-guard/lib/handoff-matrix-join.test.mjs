// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { joinPlannedRows, readHandoffMatrix } from "./handoff-matrix.mjs";
import { compact, compactRow, fullRow, HEAD, handoff, planned } from "./harness/handoff-matrix.test-support.mjs";

test("joins each compact row to its planned row by id, in the older key order", () => {
  const joined = joinPlannedRows(readHandoffMatrix(compact([compactRow])), [planned]);
  assert.deepEqual(joined.problems, []);
  assert.deepEqual(Object.keys(joined.rows[0]), [
    "id",
    "contract",
    "path",
    "proof",
    "expected",
    "observed",
    "status",
    "evidence",
    "headSha",
  ]);
  assert.deepEqual(joined.rows[0], {
    id: "R1",
    contract: "AC-1",
    path: "success-line",
    proof: "proof-ac1",
    expected: "an OK line",
    observed: "the OK line printed",
    status: "pass",
    evidence: "ev-ac1",
    headSha: HEAD,
  });
});

test("reports each row the join cannot pair, and passes the older shape through", () => {
  const rows = [
    compactRow,
    { ...compactRow },
    { ...compactRow, id: "R9" },
    { ...compactRow, id: "R2", contract: "AC-9" },
    { ...compactRow, id: "R4", contract: "AC-2" },
  ];
  const plannedRows = [
    planned,
    { ...planned, id: "R2", contract: "AC-2" },
    { ...planned, id: "R3" },
    { ...planned, id: "R4" },
  ];
  assert.deepEqual(joinPlannedRows(readHandoffMatrix(compact(rows)), plannedRows).problems, [
    "acceptance matrix row R1 appears more than once",
    "acceptance matrix row R9 matches no planned row in the issue body",
    "acceptance matrix row R2 is for criterion AC-9, which is absent from the issue body, so it matches no planned row",
    'acceptance matrix row R4 names contract "AC-2", but its planned row names AC-1',
    "planned row R2 has no acceptance matrix row",
    "planned row R3 has no acceptance matrix row",
  ]);
  const older = readHandoffMatrix(handoff(JSON.stringify([fullRow])));
  assert.deepEqual(joinPlannedRows(older, []), { rows: [fullRow], problems: [] });
});

const observed = (id, contract) => ({ id, contract, status: "pass", observed: "seen", headSha: HEAD });
const read = (...rows) => ({ rows, headSha: HEAD, compact: true });
const ids = (rows) => rows.map((row) => row.id);

const ABSENT = "which is absent from the issue body, so it matches no planned row";
const absent = (id, contract) => `acceptance matrix row ${id} is for criterion ${contract}, ${ABSENT}`;

test("names the criterion of a row whose planned row the body dropped, and leaves the row out", () => {
  const joined = joinPlannedRows(read(observed("R1", "AC-1"), observed("R6", "AC-6")), [planned]);
  assert.deepEqual(joined.problems, [absent("R6", "AC-6")]);
  assert.deepEqual(ids(joined.rows), ["R1"]);
});

test("keeps the id wording for a row whose criterion the body plans under another id", () => {
  const joined = joinPlannedRows(read(observed("R1", "AC-1"), observed("R7", "AC-1")), [planned]);
  assert.deepEqual(joined.problems, ["acceptance matrix row R7 matches no planned row in the issue body"]);
  assert.deepEqual(ids(joined.rows), ["R1"]);
});

test("names a removed criterion on a row that reuses a planned id, and leaves each such row out", () => {
  const rows = [observed("R1", "AC-1"), observed("R1", "AC-6"), observed("R2", "AC-9")];
  const joined = joinPlannedRows(read(...rows), [planned, { ...planned, id: "R2", contract: "AC-2" }]);
  const unobserved = "planned row R2 has no acceptance matrix row";
  assert.deepEqual(joined.problems, [absent("R1", "AC-6"), absent("R2", "AC-9"), unobserved]);
  assert.deepEqual(ids(joined.rows), ["R1"]);
});

// One line for each of the three handoff rows, and one for the planned row R2 that has none.
const DISAGREEING_LINES = 4;

test("every line about a handoff that disagrees with the issue body says planned row", () => {
  const rows = [observed("R6", "AC-6"), observed("R7", "AC-1"), observed("R1", "AC-2")];
  const { problems } = joinPlannedRows(read(...rows), [planned, { ...planned, id: "R2", contract: "AC-2" }]);
  assert.equal(problems.length, DISAGREEING_LINES);
  assert.ok(
    problems.every((line) => line.includes("planned row")),
    problems.join("\n"),
  );
});

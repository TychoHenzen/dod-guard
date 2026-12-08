// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { test as it } from "node:test";
import { readHandoffMatrix } from "../../../lib/handoff-matrix.mjs";
import { build, evidenceFor } from "./testing/handoff-build-harness.mjs";
import { buildHandoff, gate, ROWS_904 } from "./testing/handoff-proof-harness.mjs";

const CLAUSE = "the process still ran 120 seconds after the stop line";
const NAMES = ["post-push", "finalization"];
const SHAPE = "notExercised must be a non-empty list of clause texts";
const VERIFIED = { status: 0, json: { outcome: "verified", remainder: [] } };
const REFUSED = { code: 1, out: "", named: true };
const refusal = (status) =>
  `records a clause that was not exercised, so its status cannot be ${status}; write unverified`;
const stopped = (text) => ({ status: 1, json: { outcome: "actionable remainder", remainder: [text] } });
const gateEach = (handoff) => Promise.all(NAMES.map((name) => gate(name, { handoff })));

function listing(id, extra) {
  const evidence = evidenceFor();
  Object.assign(evidence.rows[id], extra);
  return evidence;
}

function handWritten(extra) {
  const rows = ROWS_904.map((row) => {
    if (row.id === "R1") {
      return { ...row, ...extra };
    }
    return row;
  });
  return buildHandoff(rows);
}

// named holds the whole error text when the message is missing from it, so a failing assert prints it.
async function attempt(evidence, message) {
  const { code, out, err } = await build(evidence);
  return { code, out, named: err.includes(message) || err };
}

it("refuses a pass or inapplicable evidence row that lists an unexercised clause", async () => {
  const passing = await attempt(listing("R1", { notExercised: [CLAUSE] }), `row R1 entry ${refusal("pass")}`);
  assert.deepEqual(passing, REFUSED);
  const waived = listing("R8", { notExercised: [CLAUSE] });
  assert.deepEqual(await attempt(waived, `row R8 entry ${refusal("inapplicable")}`), REFUSED);
});

it("builds the row as unverified and both proofs stop on its status", async () => {
  const { code, out } = await build(listing("R1", { status: "unverified", notExercised: [CLAUSE] }));
  assert.equal(code, 0);
  assert.ok(out.includes("Remainder: R1"), out);
  assert.deepEqual(readHandoffMatrix(out).rows.find((row) => row.id === "R1").notExercised, [CLAUSE]);
  for (const result of await gateEach(out)) {
    assert.equal(result.status, 1);
    assert.ok(
      result.json.remainder.includes("acceptance matrix: R1 has non-passing status unverified"),
      JSON.stringify(result.json),
    );
  }
  // The proofs see a compact row's list only if the planned-row join copies it, so edit this one to pass.
  const edited = out.replace('"status":"unverified"', '"status":"pass"');
  const expected = stopped(`acceptance matrix: R1 ${refusal("pass")}`);
  assert.deepEqual(
    await gateEach(edited),
    NAMES.map(() => expected),
  );
});

it("proofs refuse a hand-written pass row that lists a clause", async () => {
  const expected = stopped(`acceptance matrix: R1 ${refusal("pass")}`);
  const results = await gateEach(handWritten({ notExercised: [CLAUSE] }));
  assert.deepEqual(
    results,
    NAMES.map(() => expected),
  );
});

it("refuses an empty list, blank text and a non-list", async () => {
  const values = [[], [""], "text", null];
  const attempts = values.map((value) => attempt(listing("R1", { notExercised: value }), `row R1 entry ${SHAPE}`));
  assert.deepEqual(
    await Promise.all(attempts),
    values.map(() => REFUSED),
  );
  const result = await gate("post-push", { handoff: handWritten({ notExercised: [] }) });
  assert.deepEqual(result, stopped(`acceptance matrix: R1 ${SHAPE}`));
});

it("a fully observed pass row still verifies, and so does the row rebuilt once the clause is exercised", async () => {
  const unexercised = await build(listing("R1", { status: "unverified", notExercised: [CLAUSE] }));
  assert.equal(unexercised.code, 0);
  const { code, out } = await build(evidenceFor());
  assert.equal(code, 0);
  assert.deepEqual(
    await gateEach(out),
    NAMES.map(() => VERIFIED),
  );
});

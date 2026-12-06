// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { test } from "node:test";
import { readHandoffMatrix } from "../../../lib/handoff-matrix.mjs";
import { parseIssueBodyRecords } from "../../../lib/issue-body-records.mjs";
import { build, evidenceFor } from "./testing/handoff-build-harness.mjs";
import { BODY_TEXT, gate } from "./testing/handoff-proof-harness.mjs";

// In the #904 body R8 is a planned inapplicable row with a reason, and R1 is a pending row with none.
const byId = (rows, id) => rows.find((row) => row.id === id);
const builtRow = (out, id) => byId(readHandoffMatrix(out).rows, id);

test("keeps the planned reason of an inapplicable row whose entry states none", async () => {
  const evidence = evidenceFor();
  Reflect.deleteProperty(evidence.rows.R8, "reason");
  const { code, out, err } = await build(evidence);
  assert.equal(code, 0, err);
  const planned = byId(parseIssueBodyRecords(BODY_TEXT).input.plannedAcceptanceMatrix, "R8");
  assert.equal(builtRow(out, "R8").reason, planned.reason);
  assert.equal((await gate("post-push", { handoff: out })).status, 0);
});

test("keeps the entry's own reason over the planned one", async () => {
  const evidence = evidenceFor();
  evidence.rows.R8.reason = "ruled out at the head";
  const { code, out, err } = await build(evidence);
  assert.equal(code, 0, err);
  assert.equal(builtRow(out, "R8").reason, "ruled out at the head");
});

test("names an inapplicable row that neither the entry nor the plan gives a reason", async () => {
  const evidence = evidenceFor();
  evidence.rows.R1 = { observed: "R1 does not apply.", status: "inapplicable" };
  const { code, out, err } = await build(evidence);
  assert.equal(code, 1);
  assert.equal(out, "");
  assert.ok(err.includes("row R1 entry is inapplicable and needs a reason, because its planned row states none"), err);
});

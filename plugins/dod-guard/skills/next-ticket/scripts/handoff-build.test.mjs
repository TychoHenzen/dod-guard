// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { test } from "node:test";
import { joinPlannedRows, readHandoffMatrix } from "../../../lib/handoff-matrix.mjs";
import { parseIssueBodyRecords } from "../../../lib/issue-body-records.mjs";
import { ACCEPTANCE_MATRIX_FIELDS } from "../../../lib/matrix-row-normalize.mjs";
import { build, evidenceFor, TASK_IDS } from "./testing/handoff-build-harness.mjs";
import { BODY_TEXT, gate, HEAD_904 } from "./testing/handoff-proof-harness.mjs";

const TRAILING_COMMA = /,$/;

test("prints a matrix block that parses for quotes and backslashes", async () => {
  const evidence = evidenceFor();
  evidence.rows.R1.observed = 'said "ok" in C:\\temp\\x';
  const { code, out } = await build(evidence);
  assert.equal(code, 0);
  const row = readHandoffMatrix(out).rows.find((item) => item.id === "R1");
  assert.equal(row.observed, 'said "ok" in C:\\temp\\x');
});

test("output passes post-push", async () => {
  const { out } = await build(evidenceFor());
  const result = await gate("post-push", { handoff: out });
  assert.equal(result.status, 0);
  assert.equal(result.json.outcome, "verified");
});

test("writes each row on one line with only what was observed, and joins back in the full key order", async () => {
  const { out } = await build(evidenceFor());
  const planned = parseIssueBodyRecords(BODY_TEXT).input.plannedAcceptanceMatrix;
  const lines = out.split("\n").filter((line) => line.startsWith('{"id":'));
  assert.equal(lines.length, planned.length);
  assert.deepEqual(Object.keys(JSON.parse(lines[0].replace(TRAILING_COMMA, ""))), [
    "id",
    "contract",
    "status",
    "observed",
  ]);
  assert.ok(out.includes(`{"headSha":"${HEAD_904}","rows":[\n`), out);
  const { rows, problems } = joinPlannedRows(readHandoffMatrix(out), planned);
  assert.deepEqual(problems, []);
  assert.deepEqual(Object.keys(rows[0]), ACCEPTANCE_MATRIX_FIELDS);
});

test("post-push names a planned row the compact matrix lost", async () => {
  const { out } = await build(evidenceFor());
  const lost = out
    .split("\n")
    .filter((line) => !line.startsWith('{"id":"R2",'))
    .join("\n");
  assert.notEqual(lost, out);
  const result = await gate("post-push", { handoff: lost });
  assert.equal(result.status, 1);
  assert.ok(result.json.remainder.includes("planned row R2 has no acceptance matrix row"), JSON.stringify(result.json));
});

test("takes every identity field and the evidence id from the planned row", async () => {
  const planned = parseIssueBodyRecords(BODY_TEXT).input.plannedAcceptanceMatrix;
  const { out } = await build(evidenceFor());
  assert.equal(out.includes(planned[0].expected), false, "the handoff does not copy the planned row");
  for (const [at, row] of joinPlannedRows(readHandoffMatrix(out), planned).rows.entries()) {
    const { id, contract, path, proof, expected, evidence } = planned[at];
    assert.deepEqual({ id: row.id, contract: row.contract, path: row.path }, { id, contract, path });
    assert.deepEqual([row.proof, row.expected, row.evidence], [proof, expected, evidence]);
  }
});

test("writes each task as its id, commit and result, and copies nothing the issue body holds", async () => {
  const evidence = evidenceFor();
  evidence.tasks[0].result = "Tests\npass.";
  const { code, out } = await build(evidence);
  assert.equal(code, 0);
  const bullets = out.split("\n").filter((line) => line.startsWith("- T"));
  assert.deepEqual(bullets, [
    `- T1: commit ${HEAD_904}. Tests pass.`,
    ...TASK_IDS.slice(1).map((id) => `- ${id}: commit ${HEAD_904}. ok`),
  ]);
  assert.equal(out.includes("ev-t1-change"), false);
});

test("lists the failed ids in Remainder", async () => {
  const evidence = evidenceFor();
  evidence.rows.R2.status = "failed";
  const { code, out } = await build(evidence);
  assert.equal(code, 0);
  assert.ok(out.includes("Remainder: R2"), out);
});

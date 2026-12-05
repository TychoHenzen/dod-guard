// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { test } from "node:test";
import { build, evidenceFor } from "./testing/handoff-build-harness.mjs";

test("names a planned row with no evidence", async () => {
  const evidence = evidenceFor();
  evidence.rows = Object.fromEntries(Object.entries(evidence.rows).filter(([id]) => id !== "R1"));
  const { code, out, err } = await build(evidence);
  assert.equal(code, 1);
  assert.ok(err.includes("row R1 has no evidence entry"), err);
  assert.equal(out, "");
});

test("names an evidence entry that matches no row", async () => {
  const evidence = evidenceFor();
  evidence.rows.R99 = { observed: "x", status: "pass" };
  const { code, out, err } = await build(evidence);
  assert.equal(code, 1);
  assert.ok(err.includes("evidence entry R99 matches no planned row"), err);
  assert.equal(out, "");
});

test("refuses an identity field in the evidence file", async () => {
  const evidence = evidenceFor();
  Object.assign(evidence.rows.R1, { id: "R9", evidence: "ev-made-up", proof: "x" });
  Object.assign(evidence.tasks[0], { child: "made-up" });
  const { code, out, err } = await build(evidence);
  assert.equal(code, 1);
  assert.ok(err.includes("row R1 entry field evidence comes from the plan, not the evidence file"), err);
  assert.ok(err.includes("row R1 entry field id comes from the plan"), err);
  assert.ok(err.includes("task T1 entry field child comes from the plan"), err);
  assert.equal(out, "");
});

test("names a malformed row or task entry", async () => {
  const evidence = evidenceFor();
  evidence.rows.R1.observed = " ";
  evidence.rows.R2.status = "done";
  evidence.tasks[1].files = ["a.mjs"];
  evidence.tasks[2].commit = "c";
  evidence.tasks.pop();
  evidence.tasks.push({ id: "T9", commit: "none", result: "r" });
  const { code, err } = await build(evidence);
  assert.equal(code, 1);
  for (const message of [
    "row R1 entry needs a non-empty observed",
    "row R2 entry status must be one of",
    "task T2 entry field files is no longer part of the handoff: the commit names its files",
    "task T3 entry commit must be a git sha of 7 to 40 hex digits, or none",
    "task T4 has no evidence entry",
    "task entry T9 matches no planned task",
  ]) {
    assert.ok(err.includes(message), `${message} missing from ${err}`);
  }
});

test("refuses two evidence entries for one task and builds nothing", async () => {
  const evidence = evidenceFor();
  evidence.tasks.push({ ...evidence.tasks[0], commit: "other" });
  const { code, out, err } = await build(evidence);
  assert.equal(code, 1);
  assert.ok(err.includes("task entry T1 appears more than once"), err);
  assert.equal(out, "");
});

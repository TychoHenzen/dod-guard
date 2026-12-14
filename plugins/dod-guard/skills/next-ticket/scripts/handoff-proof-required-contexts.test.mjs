// finalization holds the ## Preflight checkpoint rows to the contexts the base branch's protection requires (#1461).
import assert from "node:assert/strict";
import test from "node:test";
import { checkpointRows, gate, HEAD_904 } from "./testing/handoff-proof-harness.mjs";
import { protectionFor } from "./testing/protection-fixtures.mjs";

const FIVE = ["build-test", "plugin-config", "static-analysis", "package-integrity", "quality-guard"];
const rowsFor = (contexts, state = "present") =>
  contexts.map((context) => ({ ...checkpointRows(HEAD_904, state)[0], context }));
const stops = (remainder) => ({ status: 1, json: { outcome: "actionable remainder", remainder } });
const verified = { status: 0, json: { outcome: "verified", remainder: [] } };
const noRow = (context) => `required context ${context} has no row in the preflight checkpoint`;
const notRequired = (context) =>
  `preflight checkpoint has a row for ${context}, which the base branch does not require`;

test("E1: required checks with no row stop finalization, and each is named", async () => {
  const result = await gate("finalization", {
    protection: protectionFor(FIVE),
    checkpoint: rowsFor(["build-test", "quality-guard"]),
  });

  assert.deepEqual(result, stops([noRow("plugin-config"), noRow("static-analysis"), noRow("package-integrity")]));
});

test("E2: a row for a check the base branch does not require stops finalization, and names it", async () => {
  const result = await gate("finalization", { checkpoint: rowsFor(["build-test", "quality-guard", "codeql"]) });

  assert.deepEqual(result, stops([notRequired("codeql")]));
});

test("a missing context and an extra row are both named in one run", async () => {
  const result = await gate("finalization", { checkpoint: rowsFor(["build-test", "codeql"]) });

  assert.deepEqual(result, stops([noRow("quality-guard"), notRequired("codeql")]));
});

test("Keeps: one passing row at the head for every required check, and no other row, passes", async () => {
  const result = await gate("finalization", { protection: protectionFor(FIVE), checkpoint: rowsFor(FIVE) });

  assert.deepEqual(result, verified);
});

test("Keeps: a repository whose protection requires other checks is judged against its own list", async () => {
  const protection = protectionFor(["lint", "unit"]);

  assert.deepEqual(await gate("finalization", { protection, checkpoint: rowsFor(["lint", "unit"]) }), verified);
  assert.deepEqual(
    await gate("finalization", { protection, checkpoint: rowsFor(["build-test", "quality-guard"]) }),
    stops([noRow("lint"), noRow("unit"), notRequired("build-test"), notRequired("quality-guard")]),
  );
});

test("reads the contexts list when the protection has no checks list", async () => {
  const protection = { strict: true, contexts: ["build-test", "quality-guard"], checks: [] };

  assert.deepEqual(await gate("finalization", { protection }), verified);
});

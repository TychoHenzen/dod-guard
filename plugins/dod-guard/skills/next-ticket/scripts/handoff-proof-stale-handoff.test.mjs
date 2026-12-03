// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { test } from "node:test";
import { build, evidenceFor } from "./testing/handoff-build-harness.mjs";
import { gate } from "./testing/handoff-proof-harness.mjs";

const AC6_LINE = [
  "acceptance matrix row R11 is for criterion AC-6, which is absent from the issue body,",
  "so it matches no planned row",
].join(" ");
const STALE_HANDOFF_WORDS = /planned row|, expected /u;

// The builder writes no row the issue body lacks, so the row is added to the printed
// matrix the way a handoff written against an older body held it.
async function handoffWithOlderRow() {
  const { out } = await build(evidenceFor());
  const row = JSON.stringify({ id: "R11", contract: "AC-6", status: "pass", observed: "AC-6 was seen." });
  const older = out.replace("\n]}", `,\n${row}\n]}`);
  if (older === out) {
    throw new Error(`the printed matrix has no closing line to add the row before: ${out}`);
  }
  return older;
}

test("post-push exits 1 and names a criterion the issue body no longer has, and nothing else", async () => {
  const result = await gate("post-push", { handoff: await handoffWithOlderRow() });
  assert.deepEqual(result, { status: 1, json: { outcome: "actionable remainder", remainder: [AC6_LINE] } });
});

test("finalization names the same criterion", async () => {
  const result = await gate("finalization", { handoff: await handoffWithOlderRow() });
  assert.equal(result.status, 1);
  assert.ok(result.json.remainder.includes(AC6_LINE), JSON.stringify(result.json));
});

test("a failed row is reported as a row, not as a stale handoff", async () => {
  const evidence = evidenceFor();
  evidence.rows.R4.status = "failed";
  const { out } = await build(evidence);
  const result = await gate("post-push", { handoff: out });
  const { remainder } = result.json;
  assert.equal(result.status, 1);
  assert.ok(remainder.includes("acceptance matrix: R4 has non-passing status failed"), remainder.join("\n"));
  assert.deepEqual(
    remainder.filter((line) => STALE_HANDOFF_WORDS.test(line)),
    [],
  );
});

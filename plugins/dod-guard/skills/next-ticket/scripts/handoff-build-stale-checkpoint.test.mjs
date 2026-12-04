// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { test } from "node:test";
import { build, evidenceFor } from "./testing/handoff-build-harness.mjs";
import { BODY_TEXT, checkpointRows, HEAD_904, withCheckpoint } from "./testing/handoff-proof-harness.mjs";

const SHA_LENGTH = 40;
const OLD_HEAD = "a".repeat(SHA_LENGTH);
const NOT_AN_OBJECT = 42;

const previous = (rows) => withCheckpoint("## Implementation handoff\n\n- old bullet\n", rows);
const built = (remainder) => ({ code: 0, err: "", remainder });

// The exit code and stderr are compared too, so a refused build shows its reason in the diff.
async function rebuild(previousHandoff, evidence = evidenceFor()) {
  const { code, out, err } = await build(evidence, BODY_TEXT, previousHandoff);
  const remainder = out.split("\n").find((line) => line.startsWith("Remainder:"));
  return { out, seen: { code, err, remainder } };
}

test("names a carried checkpoint bound to an old head instead of none", async () => {
  const { seen } = await rebuild(previous(checkpointRows(OLD_HEAD)));
  assert.deepEqual(seen, built("Remainder: preflight checkpoint is stale (rows bound to another head: 2)"));
});

test("lists the open matrix rows ahead of the stale checkpoint", async () => {
  const evidence = evidenceFor();
  evidence.rows.R2.status = "failed";
  const { seen } = await rebuild(previous(checkpointRows(OLD_HEAD)), evidence);
  assert.deepEqual(seen, built("Remainder: R2, preflight checkpoint is stale (rows bound to another head: 2)"));
});

test("writes none when every carried row is bound to the head, whatever its state", async () => {
  const present = await rebuild(previous(checkpointRows(HEAD_904, "present")));
  const failed = await rebuild(previous(checkpointRows(HEAD_904, "failed")));
  assert.deepEqual(present.seen, built("Remainder: none"));
  assert.deepEqual(failed.seen, built("Remainder: none"));
});

test("counts a row with no head and skips malformed rows", async () => {
  const malformed = [NOT_AN_OBJECT, { context: "", state: "present", headSha: OLD_HEAD }];
  const { seen } = await rebuild(previous([{ context: "build-test", state: "present" }, ...malformed]));
  assert.deepEqual(seen, built("Remainder: preflight checkpoint is stale (rows bound to another head: 1)"));
});

test("drops the stale note once the rows are rewritten at the head", async () => {
  const stale = await rebuild(previous(checkpointRows(OLD_HEAD)));
  const rewritten = stale.out.replace(JSON.stringify(checkpointRows(OLD_HEAD)), JSON.stringify(checkpointRows()));
  assert.notEqual(rewritten, stale.out);
  const { seen } = await rebuild(rewritten);
  assert.deepEqual(seen, built("Remainder: none"));
});

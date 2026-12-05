// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { test } from "node:test";
import { checkpointSection, readPreflightCheckpoint } from "../../../lib/preflight-checkpoint.mjs";
import { build, evidenceFor } from "./testing/handoff-build-harness.mjs";
import { BODY_TEXT, checkpointRows, gate, HEAD_904, withCheckpoint } from "./testing/handoff-proof-harness.mjs";

const SHA_LENGTH = 40;
const OLD_HEAD = "a".repeat(SHA_LENGTH);
const previousHandoff = () => withCheckpoint("## Implementation handoff\n\n- old bullet\n", checkpointRows(OLD_HEAD));

test("carries the previous Preflight checkpoint section unchanged", async () => {
  const { code, out } = await build(evidenceFor(), BODY_TEXT, previousHandoff());
  assert.equal(code, 0);
  assert.deepEqual(readPreflightCheckpoint(out), { rows: checkpointRows(OLD_HEAD) });
  assert.ok(out.endsWith(checkpointSection(previousHandoff()).section), out);
});

test("a carried checkpoint is reported as bound to the old head, never as missing", async () => {
  const { out } = await build(evidenceFor(), BODY_TEXT, previousHandoff());
  const result = await gate("finalization", { handoff: out, checkpoint: null });
  assert.equal(result.status, 1);
  assert.ok(
    result.json.remainder.includes(`required context build-test is bound to ${OLD_HEAD}, expected ${HEAD_904}`),
    JSON.stringify(result.json),
  );
  assert.equal(result.json.remainder.includes("handoff has no ## Preflight checkpoint section"), false);
});

test("without a previous checkpoint the output is unchanged", async () => {
  const plain = await build(evidenceFor());
  const none = await build(evidenceFor(), BODY_TEXT, "## Implementation handoff\n\n- old bullet\n");
  assert.equal(none.code, 0);
  assert.equal(none.out, plain.out);
});

test("refuses a previous handoff with two checkpoint sections and builds nothing", async () => {
  const twice = `${previousHandoff()}\n${previousHandoff()}`;
  const { code, out, err } = await build(evidenceFor(), BODY_TEXT, twice);
  assert.equal(code, 1);
  assert.equal(out, "");
  assert.ok(err.includes("handoff has more than one ## Preflight checkpoint section"), err);
});

test("the rebuilt handoff passes finalization once the carried rows are rewritten at the new head", async () => {
  const { out } = await build(evidenceFor(), BODY_TEXT, previousHandoff());
  const rewritten = out.replace(JSON.stringify(checkpointRows(OLD_HEAD)), JSON.stringify(checkpointRows(HEAD_904)));
  assert.notEqual(rewritten, out);
  const result = await gate("finalization", { handoff: rewritten, checkpoint: null });
  assert.deepEqual(result, { status: 0, json: { outcome: "verified", remainder: [] } });
});

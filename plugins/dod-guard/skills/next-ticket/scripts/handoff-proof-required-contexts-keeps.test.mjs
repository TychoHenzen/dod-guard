// What finalization still stops on once it also compares the checkpoint rows with the base branch's protection (#1461).
import assert from "node:assert/strict";
import test from "node:test";
import { checkpointRows, gate, HEAD_904 } from "./testing/handoff-proof-harness.mjs";

const stops = (remainder) => ({ status: 1, json: { outcome: "actionable remainder", remainder } });
const NONE_REQUIRED =
  "the base branch's protection lists no required checks, so the preflight checkpoint has none to be complete against";

test("Keeps: a pending row bound to the head, and a row at another head, still stop and name their check", async () => {
  const [build, guard] = checkpointRows();
  const pending = await gate("finalization", { checkpoint: [build, { ...guard, state: "pending" }] });
  const stale = await gate("finalization", { checkpoint: [build, { ...guard, headSha: "deadbeef" }] });

  assert.deepEqual(pending, stops(["required context quality-guard is pending"]));
  assert.deepEqual(stale, stops([`required context quality-guard is bound to deadbeef, expected ${HEAD_904}`]));
});

test("Keeps: a base branch with no required checks still stops, however it is saved", async () => {
  for (const protection of [{ checks: [], contexts: [] }, {}, { message: "Branch not protected" }]) {
    // biome-ignore lint/performance/noAwaitInLoops: Each case runs the proof once.
    const result = await gate("finalization", { protection });

    assert.equal(result.status, 1, JSON.stringify(protection));
    assert.ok(result.json.remainder.includes(NONE_REQUIRED), JSON.stringify(result.json));
  }
});

test("Keeps: a checkpoint with no rows still stops finalization", async () => {
  const result = await gate("finalization", { checkpoint: [] });

  assert.equal(result.status, 1);
  assert.ok(
    result.json.remainder.includes("preflight checkpoint has no required context row"),
    JSON.stringify(result.json),
  );
});

test("a malformed row is named as malformed and is not also reported as a missing context", async () => {
  const [build, guard] = checkpointRows();
  const { state: _state, ...noState } = guard;
  const result = await gate("finalization", { checkpoint: [build, noState] });

  assert.deepEqual(result, stops(["preflight checkpoint row 2 is malformed"]));
});

// The finalization proof reads the base record above the ## Preflight checkpoint rows (#1402): the
// base ref, base SHA and mergeability lines that say which base the rows were taken against.
// biome-ignore-all lint/correctness/noNodejsModules: node:test and node:assert are the test harness
import assert from "node:assert/strict";
import test from "node:test";
import {
  BASE_RECORD,
  buildHandoff,
  checkpointRows,
  gate,
  ROWS_904,
  withCheckpoint,
} from "./testing/handoff-proof-harness.mjs";

const MISSING = {
  ref: "the ## Preflight checkpoint section has no base ref line above its json block",
  sha: "the ## Preflight checkpoint section has no base SHA line above its json block",
  mergeability: "the ## Preflight checkpoint section has no mergeability line above its json block",
};
const BASE_REF_LINE = /- Base ref: .*/u;
const BASE_SHA_LINE = /- Base SHA: .*/u;

// The finalization proof over the 904 handoff whose checkpoint carries baseRecord above its rows.
function finalizeWith(baseRecord) {
  return gate("finalization", {
    handoff: withCheckpoint(buildHandoff(ROWS_904), checkpointRows(), baseRecord),
    checkpoint: null,
  });
}

const without = (label) =>
  BASE_RECORD.split("\n")
    .filter((line) => !line.startsWith(`- ${label}:`))
    .join("\n");

test("E2: a checkpoint with rows and no base record stops finalization, naming each missing line", async () => {
  const result = await finalizeWith("");

  assert.deepEqual(result, {
    status: 1,
    json: { outcome: "actionable remainder", remainder: [MISSING.ref, MISSING.sha, MISSING.mergeability] },
  });
});

test("E2: each base record line that is left out is named on its own", async () => {
  const cases = [
    ["Base ref", MISSING.ref],
    ["Base SHA", MISSING.sha],
    ["Mergeability", MISSING.mergeability],
  ];
  for (const [label, line] of cases) {
    // biome-ignore lint/performance/noAwaitInLoops: Each case runs the proof once, and the order keeps failures readable.
    const result = await finalizeWith(without(label));

    assert.deepEqual(result.json.remainder, [line], label);
    assert.equal(result.status, 1, label);
  }
});

test("a blank value, or a base SHA that names no commit, counts as a missing line", async () => {
  const blank = BASE_RECORD.replace(BASE_REF_LINE, "- Base ref:").replace(BASE_SHA_LINE, "- Base SHA: the tip");
  const result = await finalizeWith(blank);

  assert.deepEqual(result.json.remainder, [MISSING.ref, MISSING.sha]);
});

test("a base record written under the rows' json block does not count", async () => {
  const handoff = buildHandoff(ROWS_904).concat(
    "\n## Preflight checkpoint\n\n```json\n",
    `${JSON.stringify(checkpointRows())}\n\`\`\`\n\n${BASE_RECORD}\n`,
  );
  const result = await gate("finalization", { handoff, checkpoint: null });

  assert.deepEqual(result.json.remainder, [MISSING.ref, MISSING.sha, MISSING.mergeability]);
});

test("Keeps: a checkpoint with all three base record lines verifies, with or without list dashes", async () => {
  const plain = BASE_RECORD.replaceAll("- ", "");

  for (const record of [BASE_RECORD, plain]) {
    // biome-ignore lint/performance/noAwaitInLoops: Each case runs the proof once, and the order keeps failures readable.
    assert.deepEqual(await finalizeWith(record), { status: 0, json: { outcome: "verified", remainder: [] } });
  }
});

test("post-push still never reads the checkpoint, so a missing base record does not stop it", async () => {
  const handoff = withCheckpoint(buildHandoff(ROWS_904), checkpointRows(), "");

  assert.deepEqual(await gate("post-push", { handoff, checkpoint: null }), {
    status: 0,
    json: { outcome: "verified", remainder: [] },
  });
});

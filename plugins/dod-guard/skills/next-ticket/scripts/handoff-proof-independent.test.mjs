import assert from "node:assert/strict";
import test from "node:test";
import { BODY_TEXT, gate, run, withTempFile } from "./testing/handoff-proof-harness.mjs";

const ALL_INDEPENDENT = BODY_TEXT.replaceAll('"independent": false', '"independent": true');
const refine = (body) => withTempFile("body.md", body, (file) => run("refinement", `--body-file=${file}`));

test("refinement names every task marked independent with no linked child", async () => {
  assert.notEqual(ALL_INDEPENDENT, BODY_TEXT);
  assert.deepEqual(await refine(ALL_INDEPENDENT), {
    status: 1,
    json: {
      outcome: "actionable remainder",
      remainder: [
        "T1 is marked independent but has no linked child issue",
        "T2 is marked independent but has no linked child issue",
        "T3 is marked independent but has no linked child issue",
        "T4 is marked independent but has no linked child issue",
      ],
    },
  });
});

test("post-push and finalization verify a body whose tasks are marked independent", async () => {
  for (const subcommand of ["post-push", "finalization"]) {
    assert.deepEqual(await gate(subcommand, { body: ALL_INDEPENDENT }), {
      status: 0,
      json: { outcome: "verified", remainder: [] },
    });
  }
});

import assert from "node:assert/strict";
import test from "node:test";
import { BODY_TEXT, gate } from "./testing/handoff-proof-harness.mjs";

const T2_ROWS = '"acceptanceEvidence": ["ev-ac3-scripts-ci"], "verificationEvidence": ["proof-ac3-scripts-ci"]';

// The #904 body with T2 also listing the row T1 lists first, the way #1176 gave
// ev-data and pf-data to both task-1 and task-2. Should the fixture drop T2's
// line, the body stays unchanged and post-push verifies, so each test fails.
function bodyWithT2Listing(acceptance, verification) {
  return BODY_TEXT.replace(
    T2_ROWS,
    `"acceptanceEvidence": ["ev-ac3-scripts-ci", "${acceptance}"], ` +
      `"verificationEvidence": ["proof-ac3-scripts-ci", "${verification}"]`,
  );
}

test("post-push names each acceptance and verification id two tasks list, and does not verify", async () => {
  const body = bodyWithT2Listing("ev-ac1-ok-line", "proof-ac1-ok-line");

  assert.deepEqual(await gate("post-push", { body }), {
    status: 1,
    json: {
      outcome: "actionable remainder",
      remainder: [
        "evidence ev-ac1-ok-line is listed under more than one task (T1, T2)",
        "evidence proof-ac1-ok-line is listed under more than one task (T1, T2)",
      ],
    },
  });
});

test("post-push names an id one task lists as acceptance and another as verification", async () => {
  const body = bodyWithT2Listing("ev-ac3-scripts-ci", "ev-ac1-ok-line");

  const { status, json } = await gate("post-push", { body });

  assert.equal(status, 1);
  assert.deepEqual(json.remainder, ["evidence ev-ac1-ok-line is listed under more than one task (T1, T2)"]);
});

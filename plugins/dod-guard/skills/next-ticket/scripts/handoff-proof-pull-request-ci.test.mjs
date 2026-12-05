import assert from "node:assert/strict";
import test from "node:test";
import { BODY_TEXT, gate, run, withTempFile } from "./testing/handoff-proof-harness.mjs";

const MARK = '"evidence": "ev-path-recovery", "expected": "';
const WHY = "which no run can supply before the draft pull request exists";
const FIX = 'move it out of the matrix to a "Pending exact-head CI" line under Verification';
const MESSAGE = `planned acceptance row R6 needs a pull request's CI run, ${WHY}; ${FIX}`;
const PR_CI_EXPECTED = "the pull request's own CI run concludes success; ";
const LOCAL_EXPECTED = "npm run test:ci-scripts exits 0; ";
const VERIFIED = { status: 0, json: { outcome: "verified", remainder: [] } };

const withExpected = (text) => {
  assert.equal(BODY_TEXT.split(MARK).length, 2);
  return BODY_TEXT.replace(MARK, MARK + text);
};
const refine = (body) => withTempFile("body.md", body, (file) => run("refinement", `--body-file=${file}`));

test("refinement refuses a planned row that only a pull request's CI run can pass", async () => {
  assert.deepEqual(await refine(withExpected(PR_CI_EXPECTED)), {
    status: 1,
    json: { outcome: "actionable remainder", remainder: [MESSAGE] },
  });
});

test("refinement verifies a planned row that a local command can pass", async () => {
  assert.deepEqual(await refine(withExpected(LOCAL_EXPECTED)), VERIFIED);
});

test("post-push and finalization never read the pull request CI rule", async () => {
  const flagged = withExpected(PR_CI_EXPECTED);
  assert.deepEqual(await gate("post-push", { body: flagged }), VERIFIED);
  assert.deepEqual(await gate("finalization", { body: flagged }), VERIFIED);
});

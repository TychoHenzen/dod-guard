// E1 of PBI #1490: record-legacy for a pull request merged before the repository's only required check ever ran.
import assert from "node:assert/strict";
import test from "node:test";
import { fixture, legacyOf } from "./closure-legacy.test-support.mjs";
import { parseCompletionRecord } from "./closure-records.mjs";
import { ClosureStop } from "./closure-stop.mjs";

const SHA_LENGTH = 40;
const BASE = "c".repeat(SHA_LENGTH);
const PRIOR = "d".repeat(SHA_LENGTH);

function predatingFixture() {
  const fx = fixture();
  fx.state.pull.base.sha = BASE;
  fx.state.runsOn = () => [];
  fx.state.history = [{ sha: PRIOR }];
  return fx;
}

test("record-legacy writes a legacy record when the required check had not run anywhere before the merge", () => {
  const fx = predatingFixture();
  legacyOf(fx);
  assert.equal(fx.state.writes.length, 1);
  const { record } = parseCompletionRecord(fx.state.comments);
  assert.equal(record.legacy, true);
  assert.equal(record.requiredChecks, "pass");
});

test("record-legacy still refuses when the head lacks a check that had already run before the merge", () => {
  const fx = predatingFixture();
  fx.state.runsOn = (sha, run) => {
    if (sha === PRIOR) {
      return [run];
    }
    return [];
  };
  assert.throws(
    () => legacyOf(fx),
    (error) => error instanceof ClosureStop && error.state.reasons.includes("required checks are incomplete or failed"),
  );
  assert.deepEqual(fx.state.writes, []);
});

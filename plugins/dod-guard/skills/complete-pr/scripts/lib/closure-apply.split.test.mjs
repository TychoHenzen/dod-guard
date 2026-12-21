import assert from "node:assert/strict";
import test from "node:test";
import { applyClosures } from "./closure-apply.mjs";
import { mutating } from "./harness/closure-fake-calls.mjs";
import { fakeGitHub } from "./harness/closure-fake-github.mjs";
import { SECOND_REPLACEMENT, SPLIT, splitSnapshot } from "./harness/closure-split-states.mjs";

const FIRST_DELIVERY_LINE = /Superseded by #840, delivered by pull request #901/;
const SECOND_DELIVERY_LINE = /Superseded by #841, delivered by pull request #902/;
const SECOND_NO_LONGER_VERIFIES = /root #841 no longer verifies/;

test("apply posts the evidence naming both replacements, closes the split issue, and sets Done", () => {
  const snapshot = splitSnapshot();
  const github = fakeGitHub(snapshot);
  assert.deepEqual(applyClosures(snapshot, { runner: github.runner }).applied, [SPLIT]);
  const closed = github.state.issues.get(SPLIT);
  assert.deepEqual([closed.state, closed.state_reason], ["closed", "completed"]);
  assert.equal(closed.comments.length, 1);
  assert.match(closed.comments[0].body, FIRST_DELIVERY_LINE);
  assert.match(closed.comments[0].body, SECOND_DELIVERY_LINE);
  assert.equal(github.state.statuses.get(`PVTI_${SPLIT}`), "Done");
});

test("apply re-reads every replacement and stops before writing when one no longer verifies", () => {
  const snapshot = splitSnapshot();
  const github = fakeGitHub(snapshot);
  const [record] = github.state.issues.get(SECOND_REPLACEMENT).comments;
  record.body = record.body.replace("[]", '["AC-11"]');
  assert.throws(() => applyClosures(snapshot, { runner: github.runner }), SECOND_NO_LONGER_VERIFIES);
  assert.deepEqual(github.calls.filter(mutating), []);
});

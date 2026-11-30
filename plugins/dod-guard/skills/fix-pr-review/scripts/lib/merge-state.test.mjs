// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { pullRequestMergeState } from "./merge-state.mjs";

test("reports a conflict when GitHub cannot merge the pull request", () => {
  assert.deepEqual(pullRequestMergeState({ mergeable: false, mergeable_state: "dirty" }), {
    mergeable: false,
    mergeableState: "dirty",
    outcome: "conflict",
  });
});

test("reports a conflict for a draft that cannot merge", () => {
  assert.equal(pullRequestMergeState({ mergeable: false, mergeable_state: "draft" }).outcome, "conflict");
});

test("reports a conflict when the merge state is dirty", () => {
  assert.equal(pullRequestMergeState({ mergeable: true, mergeable_state: "dirty" }).outcome, "conflict");
});

test("reports unknown while GitHub computes mergeability", () => {
  assert.deepEqual(pullRequestMergeState({ mergeable: null, mergeable_state: "unknown" }), {
    mergeable: null,
    mergeableState: "unknown",
    outcome: "unknown",
  });
});

test("reports unknown for a response without the fields", () => {
  assert.deepEqual(pullRequestMergeState({}), { mergeable: null, mergeableState: null, outcome: "unknown" });
});

test("reports clear for a mergeable pull request, also when its base is behind", () => {
  for (const state of ["clean", "blocked", "unstable", "behind", "draft"]) {
    assert.equal(pullRequestMergeState({ mergeable: true, mergeable_state: state }).outcome, "clear");
  }
});

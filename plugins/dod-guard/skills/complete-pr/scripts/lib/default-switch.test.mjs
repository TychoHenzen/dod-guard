// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { moveCurrentCheckoutToDefault } from "./default-switch.mjs";
import { createGitFixture, result, submoduleUpdateEntry, TARGET_BRANCH } from "./testing/local-git-fixture.mjs";

const FETCH = ["fetch", "--no-tags", "origin", "master"];
const BASE = ["merge-base", "--is-ancestor", "master", "origin/master"];
// The fetch, the ancestor check and the refused switch, with nothing run after the refusal.
const CALLS_UP_TO_REFUSED_SWITCH = 3;

test("refuses without switching when the default branch cannot be fetched", () => {
  const fixture = createGitFixture([[FETCH, [new Error("could not read from remote")]]]);

  const moved = moveCurrentCheckoutToDefault(fixture.runner, TARGET_BRANCH, "master");

  assert.deepEqual(moved, { branch: "switch_refused", currentCheckout: "unchanged" });
  assert.deepEqual(fixture.calls, [FETCH]);
});

test("refuses when Git cannot switch to the default branch", () => {
  const fixture = createGitFixture([
    [FETCH, [result()]],
    [BASE, [result()]],
    [["switch", "master"], [new Error("local changes would be overwritten")]],
  ]);

  const moved = moveCurrentCheckoutToDefault(fixture.runner, TARGET_BRANCH, "master");

  assert.deepEqual(moved, { branch: "switch_refused", currentCheckout: "unchanged" });
  assert.equal(fixture.calls.length, CALLS_UP_TO_REFUSED_SWITCH);
});

test("reports the default checkout when the switch back fails", () => {
  const fixture = createGitFixture([
    [FETCH, [result()]],
    [BASE, [result()]],
    [["switch", "master"], [result()]],
    [["merge", "--ff-only", "origin/master"], [new Error("not a fast-forward")]],
    [["switch", TARGET_BRANCH], [new Error("cannot switch back")]],
    submoduleUpdateEntry(),
  ]);

  const moved = moveCurrentCheckoutToDefault(fixture.runner, TARGET_BRANCH, "master");

  assert.deepEqual(moved, { branch: "switch_refused", currentCheckout: "switched_to_default" });
});

test("returns no branch verdict after a fast-forward", () => {
  const fixture = createGitFixture([
    [FETCH, [result()]],
    [BASE, [result()]],
    [["switch", "master"], [result()]],
    [["merge", "--ff-only", "origin/master"], [result()]],
    submoduleUpdateEntry(),
  ]);

  const moved = moveCurrentCheckoutToDefault(fixture.runner, TARGET_BRANCH, "master");

  assert.deepEqual(moved, { branch: null, currentCheckout: "switched_to_default" });
  assert.deepEqual(fixture.calls.at(-1), ["submodule", "update", "--recursive", "-q"]);
});

test("names git's reason when a submodule cannot follow the fast-forward", () => {
  const fixture = createGitFixture([
    [FETCH, [result()]],
    [BASE, [result()]],
    [["switch", "master"], [result()]],
    [["merge", "--ff-only", "origin/master"], [result()]],
    submoduleUpdateEntry(new Error("Unable to checkout 'abc' in submodule path 'Assets'")),
  ]);

  const moved = moveCurrentCheckoutToDefault(fixture.runner, TARGET_BRANCH, "master");

  assert.deepEqual(moved, {
    branch: null,
    currentCheckout: "switched_to_default",
    staleSubmodules: "Unable to checkout 'abc' in submodule path 'Assets'",
  });
});

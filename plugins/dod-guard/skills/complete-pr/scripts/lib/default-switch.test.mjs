import assert from "node:assert/strict";
import test from "node:test";
import { fastForwardCurrentDefault, moveCurrentCheckoutToDefault } from "./default-switch.mjs";
import {
  createGitFixture,
  defaultRefEntries,
  result,
  submoduleUpdateEntry,
  TARGET_BRANCH,
} from "./testing/local-git-fixture.mjs";

const FETCH = ["fetch", "--no-tags", "origin", "master"];
const BASE = ["merge-base", "--is-ancestor", "master", "origin/master"];
const CREATE_FROM_ORIGIN = ["switch", "--track", "-c", "master", "origin/master"];
// The fetch, the two ref reads, the ancestor check and the refused switch, with nothing run after the refusal.
const CALLS_UP_TO_REFUSED_SWITCH = 5;
const NO_SUCH_REF = result("", 1);

function ranAny(calls, command) {
  return calls.some((args) => args.join(" ") === command.join(" "));
}

test("refuses without switching when the default branch cannot be fetched", () => {
  const fixture = createGitFixture([[FETCH, [new Error("could not read from remote")]]]);

  const moved = moveCurrentCheckoutToDefault(fixture.runner, TARGET_BRANCH, "master");

  assert.deepEqual(moved, { branch: "switch_refused", currentCheckout: "unchanged" });
  assert.deepEqual(fixture.calls, [FETCH]);
});

test("refuses when Git cannot switch to the default branch", () => {
  const fixture = createGitFixture([
    [FETCH, [result()]],
    ...defaultRefEntries(),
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
    ...defaultRefEntries(),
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
    ...defaultRefEntries(),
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
    ...defaultRefEntries(),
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

test("creates the default branch from origin's when the checkout has no local one", () => {
  const fixture = createGitFixture([
    [FETCH, [result()]],
    ...defaultRefEntries({ local: NO_SUCH_REF }),
    [CREATE_FROM_ORIGIN, [result()]],
    [["merge", "--ff-only", "origin/master"], [result()]],
    submoduleUpdateEntry(),
  ]);

  const moved = moveCurrentCheckoutToDefault(fixture.runner, TARGET_BRANCH, "master");

  assert.deepEqual(moved, { branch: null, currentCheckout: "switched_to_default" });
  assert.equal(ranAny(fixture.calls, BASE), false);
  assert.equal(ranAny(fixture.calls, ["switch", "master"]), false);
});

test("refuses when Git cannot create the missing default branch", () => {
  const fixture = createGitFixture([
    [FETCH, [result()]],
    ...defaultRefEntries({ local: NO_SUCH_REF }),
    [CREATE_FROM_ORIGIN, [new Error("untracked file would be overwritten")]],
  ]);

  const moved = moveCurrentCheckoutToDefault(fixture.runner, TARGET_BRANCH, "master");

  assert.deepEqual(moved, { branch: "switch_refused", currentCheckout: "unchanged" });
});

test("refuses without a switch when the fetch leaves no origin default branch to follow", () => {
  const fixture = createGitFixture([
    [FETCH, [result()]],
    ...defaultRefEntries({ local: NO_SUCH_REF, origin: NO_SUCH_REF }),
  ]);

  const moved = moveCurrentCheckoutToDefault(fixture.runner, TARGET_BRANCH, "master");

  assert.deepEqual(moved, { branch: "switch_refused", currentCheckout: "unchanged" });
  assert.equal(
    fixture.calls.some((args) => args[0] === "switch" || args[0] === "merge-base"),
    false,
  );
});

test("refuses a local default branch that origin's default branch does not follow", () => {
  const fixture = createGitFixture([[FETCH, [result()]], ...defaultRefEntries({ origin: NO_SUCH_REF })]);

  const moved = moveCurrentCheckoutToDefault(fixture.runner, TARGET_BRANCH, "master");

  assert.deepEqual(moved, { branch: "switch_refused", currentCheckout: "unchanged" });
  assert.equal(ranAny(fixture.calls, BASE), false);
});

test("refuses to fast-forward a default checkout that has no local default branch", () => {
  const fixture = createGitFixture([[FETCH, [result()]], ...defaultRefEntries({ local: NO_SUCH_REF })]);

  const moved = fastForwardCurrentDefault(fixture.runner, "master");

  assert.deepEqual(moved, { currentCheckout: "fast_forward_refused" });
  assert.equal(
    fixture.calls.some((args) => args[0] === "merge"),
    false,
  );
});

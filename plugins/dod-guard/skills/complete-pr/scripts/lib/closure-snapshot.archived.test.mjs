import assert from "node:assert/strict";
import test from "node:test";
import { planClosures } from "./closure-plan.mjs";
import { build, buildFailure, fixtureRoutes } from "./fixtures/closure-snapshot-routes.mjs";
import { ARCHIVED_ITEMS_READ } from "./snapshot-archived-query.mjs";

const numbersOf = (records) => records.map(({ number }) => number);
const itemIds = (items) => items.map(({ id }) => id);
const holdOn = (plan, number) => plan.holds.find(({ issue }) => issue === number);
const closedBy = (plan, number) =>
  plan.closes.find(({ issue }) => issue === number)?.roots.map(({ root, pullRequest }) => [root, pullRequest]);

test("an archived replacement root is kept apart from items and issues and holds the issue it names", () => {
  const snapshot = build(fixtureRoutes("archived-replacement"));
  assert.ok(!itemIds(snapshot.items).includes("PVTI_t40"));
  assert.ok(!numbersOf(snapshot.issues).includes(40));
  const kept = snapshot.archivedReplacements;
  assert.deepEqual(itemIds(kept.items), ["PVTI_t40"]);
  assert.deepEqual(numbersOf(kept.issues), [40]);
  assert.deepEqual(kept.pullRequests, []);
  const { reasons } = holdOn(planClosures(snapshot), 10);
  assert.ok(reasons.includes("root #40 unverified: completion evidence missing"), reasons.join("; "));
});

test("a delivered archived replacement is read with its pull request and sub-issue, and closes the original", () => {
  const snapshot = build(fixtureRoutes("archived-delivered"));
  const kept = snapshot.archivedReplacements;
  assert.deepEqual(itemIds(kept.items), ["PVTI_t40", "PVTI_t41"]);
  assert.deepEqual(numbersOf(kept.issues), [40, 41]);
  assert.deepEqual(numbersOf(kept.pullRequests), [24]);
  assert.ok(!numbersOf(snapshot.pullRequests).includes(24));
  const plan = planClosures(snapshot);
  assert.deepEqual(closedBy(plan, 10), [[40, 24]], JSON.stringify(plan.holds));
});

test("an archived replacement under a listed parent is still read with its pull request", () => {
  const snapshot = build(fixtureRoutes("archived-under-live-parent"));
  assert.ok(numbersOf(snapshot.issues).includes(40));
  const kept = snapshot.archivedReplacements;
  assert.deepEqual(numbersOf(kept.issues), []);
  assert.deepEqual(numbersOf(kept.pullRequests), [24]);
  const plan = planClosures(snapshot);
  assert.deepEqual(closedBy(plan, 10), [[40, 24]], JSON.stringify(plan.holds));
});

test("a replacement that names only a closed, archived original is not read and adds nothing", () => {
  const snapshot = build(fixtureRoutes("archived-original"));
  assert.deepEqual(snapshot, build(fixtureRoutes()));
  assert.equal(holdOn(planClosures(snapshot), 50), undefined);
});

test("a closed, archived original with an archived or listed replacement is named and gets no hold", () => {
  for (const variant of ["archived-both-originals", "listed-root-archived-original"]) {
    const snapshot = build(fixtureRoutes(variant));
    assert.deepEqual(snapshot.archivedClosedOriginals, [50], variant);
    assert.equal(holdOn(planClosures(snapshot), 50), undefined, variant);
  }
});

test("every page of archived items is read, and another repository's archived issue is left out", () => {
  const snapshot = build(fixtureRoutes("archived-pages"));
  assert.deepEqual(itemIds(snapshot.archivedReplacements.items), ["PVTI_t40"]);
});

test("an archived items read without its items fails the snapshot by name", () => {
  const error = buildFailure(fixtureRoutes("archived-listing-failure"));
  assert.equal(
    error?.message,
    `closure snapshot read failed: ${ARCHIVED_ITEMS_READ}: must include items nodes and pageInfo`,
  );
});

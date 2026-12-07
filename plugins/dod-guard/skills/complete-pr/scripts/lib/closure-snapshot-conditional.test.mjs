// The closure snapshot built through conditional reads (snapshot-conditional.mjs), against the healthy
// closure snapshot fixture.
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: The snapshot command writes into a temporary folder.
import { join } from "node:path";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { COMMANDS } from "./closure-commands.mjs";
import { buildClosureSnapshot } from "./closure-snapshot.mjs";
import { fakeRest } from "./closure-snapshot.test-support.mjs";
import { fixtureRoutes } from "./fixtures/closure-snapshot-routes.mjs";
import { REPO } from "./fixtures/rest-shapes.mjs";
import { conditionalRunner } from "./snapshot-conditional.mjs";
import { fakeGitHub, storeFolder } from "./snapshot-conditional.test-support.mjs";

// A fixture reply as a fake GitHub route: a slurped reply becomes its pages, any other reply one object,
// and a failed reply that failure.
function routeOf(reply) {
  if (reply.status !== 0) {
    return { failure: { status: reply.status, stderr: reply.stderr } };
  }
  const value = JSON.parse(reply.stdout);
  return Array.isArray(value) ? { pages: value } : { value };
}

// The fixture's REST routes behind a fake GitHub, with its one GraphQL read passed to the plain fake.
function fixtureGitHub() {
  const fixture = fixtureRoutes();
  const routes = Object.fromEntries(Object.entries(fixture).map(([endpoint, reply]) => [endpoint, routeOf(reply)]));
  return fakeGitHub(routes, { passThrough: (args) => fakeRest(fixture).runner(args, [0]) });
}

test("a second snapshot of an unchanged project equals the first and GitHub charges none of its REST reads", (t) => {
  const directory = storeFolder(t);
  const github = fixtureGitHub();
  const build = () => {
    const runner = conditionalRunner({ directory, spawn: github.spawn });
    return { snapshot: buildClosureSnapshot({ repository: REPO, runner }), requests: runner.requests };
  };
  const plain = buildClosureSnapshot({ repository: REPO, runner: fakeRest(fixtureRoutes()).runner });

  const cold = build();
  const warm = build();

  assert.deepEqual(cold.snapshot, plain);
  assert.deepEqual(warm.snapshot, plain);
  assert.ok(cold.requests.charged > 0);
  assert.equal(warm.requests.charged, 0);
  assert.equal(warm.requests.notModified, cold.requests.charged);
  assert.equal(warm.requests.passedThrough, 1);
});

test("the snapshot command's summary says what GitHub charged for its reads", (t) => {
  const output = join(storeFolder(t), "snapshot.json");
  const runner = conditionalRunner({ directory: storeFolder(t), spawn: fixtureGitHub().spawn });

  const summary = COMMANDS.snapshot({ repository: REPO, output }, runner);

  assert.deepEqual(summary.requests, runner.requests);
  assert.equal(summary.requests.passedThrough, 1);
});

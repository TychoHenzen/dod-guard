// The closure snapshot built through conditional reads (snapshot-conditional.mjs), against the healthy
// closure snapshot fixture.
import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import { runCli } from "../closure.mjs";
import { COMMANDS } from "./closure-commands.mjs";
import { buildClosureSnapshot } from "./closure-snapshot.mjs";
import { ENDPOINT, fakeRest } from "./closure-snapshot.test-support.mjs";
import { capture, failedAt } from "./fixtures/closure-snapshot-cli.mjs";
import { fixtureRoutes } from "./fixtures/closure-snapshot-routes.mjs";
import { REPO } from "./fixtures/rest-shapes.mjs";
import { conditionalSetup } from "./snapshot-conditional.test-support.mjs";

// The JSON state a failure line ends with, such as `closure snapshot failed: <message> {"requests":{...}}`.
const STATE_AT_LINE_END = / (\{.*\})\n$/u;

// A fixture reply as a fake GitHub route: a slurped reply becomes its pages, any other reply one object,
// and a failed reply that failure.
function routeOf(reply) {
  if (reply.status !== 0) {
    return { failure: { status: reply.status, stderr: reply.stderr } };
  }
  const value = JSON.parse(reply.stdout);
  return Array.isArray(value) ? { pages: value } : { value };
}

// The fixture's REST routes behind a fake GitHub, with its two GraphQL reads passed to the plain fake.
// `overrides` replaces whole routes, such as one that fails.
function fixtureSetup(t, overrides = {}) {
  const fixture = fixtureRoutes();
  const routes = Object.fromEntries(Object.entries(fixture).map(([endpoint, reply]) => [endpoint, routeOf(reply)]));
  return conditionalSetup(
    t,
    { ...routes, ...overrides },
    { passThrough: (args) => fakeRest(fixture).runner(args, [0]) },
  );
}

test("a second snapshot of an unchanged project equals the first and GitHub charges none of its REST reads", (t) => {
  const setup = fixtureSetup(t);
  const build = () => {
    const runner = setup.runner();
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
  assert.equal(warm.requests.passedThrough, 2);
});

test("the snapshot command's summary says what GitHub charged for its reads", (t) => {
  const setup = fixtureSetup(t);
  const output = join(setup.directory, "snapshot.json");
  const runner = setup.runner();

  const summary = COMMANDS.snapshot({ repository: REPO, output }, runner);

  assert.deepEqual(summary.requests, runner.requests);
  assert.equal(summary.requests.passedThrough, 2);
});

// The snapshot reads the repository, resolves the linked Project with its one GraphQL read, then reads the
// Project's fields. A fields read GitHub answers with HTTP 400 is the second charged read and stops it.
test("a snapshot that fails after two reads prints the reads it made in its failure line", (t) => {
  const badRequest = { pages: [[]], failPages: [0] };
  const setup = fixtureSetup(t, { [ENDPOINT.fields(2)]: badRequest });
  const runner = setup.runner();
  const io = capture();
  const output = join(setup.directory, "snapshot.json");

  const code = runCli(["snapshot", `--repository=${REPO}`, `--output=${output}`], { runner, ...io });

  assert.equal(code, 1);
  assert.ok(io.text.err.startsWith(`closure snapshot failed: ${failedAt(ENDPOINT.fields(2))}`), io.text.err);
  const state = JSON.parse(STATE_AT_LINE_END.exec(io.text.err)[1]);
  assert.deepEqual(state, { requests: { charged: 2, notModified: 0, passedThrough: 1 } });
  assert.deepEqual(state.requests, runner.requests);
});

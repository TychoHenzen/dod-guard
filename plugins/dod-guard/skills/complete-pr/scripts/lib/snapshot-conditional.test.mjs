// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: The tests keep each store in its own temporary folder.
import { mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
// biome-ignore lint/correctness/noNodejsModules: The tests keep each store in its own temporary folder.
import { tmpdir } from "node:os";
// biome-ignore lint/correctness/noNodejsModules: The tests keep each store in its own temporary folder.
import { join } from "node:path";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { COMMANDS } from "./closure-commands.mjs";
import { buildClosureSnapshot } from "./closure-snapshot.mjs";
import { fakeRest } from "./closure-snapshot.test-support.mjs";
import { fixtureRoutes } from "./fixtures/closure-snapshot-routes.mjs";
import { REPO } from "./fixtures/rest-shapes.mjs";
import { conditionalRunner } from "./snapshot-conditional.mjs";
import { fakeGitHub, githubRoutes } from "./snapshot-conditional.test-support.mjs";
import { CACHE_ENV, cacheDirectory, UNUSED_DAYS } from "./snapshot-etag-store.mjs";

const COMMENTS = "repos/owner/repo/issues/7/comments?per_page=2";
const PAGED = (endpoint) => ["api", "--paginate", "--slurp", endpoint];

function storeFolder(t) {
  const directory = mkdtempSync(join(tmpdir(), "etag-store-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

function setup(t, routes, options) {
  const directory = storeFolder(t);
  const github = fakeGitHub(routes, options);
  const runner = () => conditionalRunner({ directory, spawn: github.spawn });
  return { directory, github, runner };
}

const conditional = (args) => args[2] === "--header";

test("a second read of an unchanged resource is answered 304 and returns the stored body uncharged", (t) => {
  const { github, runner } = setup(t, { "repos/owner/repo": { value: { full_name: "owner/repo" } } });

  const first = runner();
  assert.equal(first(["api", "repos/owner/repo"]).stdout, '{"full_name":"owner/repo"}');
  const second = runner();
  assert.equal(second(["api", "repos/owner/repo"]).stdout, '{"full_name":"owner/repo"}');

  assert.deepEqual(first.requests, { charged: 1, notModified: 0, passedThrough: 0 });
  assert.deepEqual(second.requests, { charged: 0, notModified: 1, passedThrough: 0 });
  assert.equal(conditional(github.calls[1]), true);
});

test("a changed resource is read in full and replaces the stored answer", (t) => {
  const routes = { "repos/owner/repo": { value: { open_issues: 1 } } };
  const { runner } = setup(t, routes);

  runner()(["api", "repos/owner/repo"]);
  routes["repos/owner/repo"].value = { open_issues: 2 };
  const changed = runner();

  assert.equal(changed(["api", "repos/owner/repo"]).stdout, '{"open_issues":2}');
  assert.deepEqual(changed.requests, { charged: 1, notModified: 0, passedThrough: 0 });
  const after = runner();
  assert.equal(after(["api", "repos/owner/repo"]).stdout, '{"open_issues":2}');
  assert.deepEqual(after.requests, { charged: 0, notModified: 1, passedThrough: 0 });
});

test("every page of an unchanged list follows the next link stored with each page, all uncharged", (t) => {
  const { runner } = setup(t, { [COMMENTS]: { pages: [[{ id: 1 }, { id: 2 }], [{ id: 3 }]] } });

  const first = runner();
  const read = first(PAGED(COMMENTS)).stdout;
  const again = runner();

  assert.equal(read, JSON.stringify([[{ id: 1 }, { id: 2 }], [{ id: 3 }]]));
  assert.equal(again(PAGED(COMMENTS)).stdout, read);
  assert.deepEqual(first.requests, { charged: 2, notModified: 0, passedThrough: 0 });
  assert.deepEqual(again.requests, { charged: 0, notModified: 2, passedThrough: 0 });
});

test("an entry added past an unchanged full last page is still read, because that page is read again in full", (t) => {
  const routes = { [COMMENTS]: { pages: [[{ id: 1 }, { id: 2 }]] } };
  const { runner } = setup(t, routes);

  runner()(PAGED(COMMENTS));
  routes[COMMENTS].pages.push([{ id: 3 }]);
  const grown = runner();

  assert.equal(grown(PAGED(COMMENTS)).stdout, JSON.stringify([[{ id: 1 }, { id: 2 }], [{ id: 3 }]]));
  assert.deepEqual(grown.requests, { charged: 2, notModified: 1, passedThrough: 0 });
});

test("an unchanged last page that is not full ends the list with no further read", (t) => {
  const endpoint = "repos/owner/repo/issues/7/comments?per_page=3";
  const { github, runner } = setup(t, { [endpoint]: { pages: [[{ id: 1 }, { id: 2 }]] } });

  runner()(PAGED(endpoint));
  const again = runner();
  again(PAGED(endpoint));

  assert.deepEqual(again.requests, { charged: 0, notModified: 1, passedThrough: 0 });
  assert.equal(github.calls.length, 2);
});

test("a later page whose stored link no longer reads leaves the whole list to gh's own paging", (t) => {
  const routes = { [COMMENTS]: { pages: [[{ id: 1 }, { id: 2 }], [{ id: 3 }]] } };
  const slurped = JSON.stringify([[{ id: 1 }, { id: 2 }], [{ id: 3 }]]);
  const { github, runner } = setup(t, routes, { passThrough: () => ({ status: 0, stdout: slurped, stderr: "" }) });

  runner()(PAGED(COMMENTS));
  routes[COMMENTS].failPages = [1];
  const fallen = runner();

  assert.equal(fallen(PAGED(COMMENTS)).stdout, slurped);
  assert.deepEqual(github.calls.at(-1), PAGED(COMMENTS));
  assert.deepEqual(fallen.requests, { charged: 3, notModified: 1, passedThrough: 0 });
});

test("a 404 is gh's own absence for a caller that accepts exit 1, and gh's text for one that does not", (t) => {
  const { runner } = setup(t, {});
  const read = runner();

  const absent = read(["api", "repos/owner/repo/branches/master/protection/required_status_checks"], [0, 1]);
  assert.equal(absent.status, 1);
  assert.match(absent.stderr, /HTTP 404/u);
  assert.throws(() => read(["api", "repos/owner/repo/issues/9"]), /gh: Not Found \(HTTP 404\)/u);
  assert.deepEqual(read.requests, { charged: 2, notModified: 0, passedThrough: 0 });
});

test("a read that never reached GitHub fails with gh's text, so the snapshot's retry can recognize it", (t) => {
  const failure = { status: 1, stderr: "error connecting to api.github.com" };
  const { runner } = setup(t, { "repos/owner/repo": { failure } });
  const read = runner();

  assert.throws(() => read(["api", "repos/owner/repo"]), /^Error: error connecting to api\.github\.com$/u);
  assert.deepEqual(read.requests, { charged: 0, notModified: 0, passedThrough: 0 });
});

test("GraphQL reads and writes go to gh exactly as asked, with nothing stored", (t) => {
  const { directory, github, runner } = setup(t, {});
  const read = runner();
  const graphql = ["api", "graphql", "-f", "query=query { viewer { login } }"];
  const write = ["api", "--method", "PATCH", "repos/owner/repo/issues/7", "-f", "state=closed"];

  read(graphql);
  read(write);

  assert.deepEqual(github.calls, [graphql, write]);
  assert.deepEqual(read.requests, { charged: 0, notModified: 0, passedThrough: 2 });
  assert.deepEqual(readdirSync(directory), []);
});

test("a damaged stored entry reads as a miss and is replaced", (t) => {
  const { directory, github, runner } = setup(t, { "repos/owner/repo": { value: { id: 1 } } });
  runner()(["api", "repos/owner/repo"]);
  const [file] = readdirSync(directory);
  writeFileSync(join(directory, file), "{not json");

  const read = runner();

  assert.equal(read(["api", "repos/owner/repo"]).stdout, '{"id":1}');
  assert.equal(conditional(github.calls.at(-1)), false);
  assert.deepEqual(read.requests, { charged: 1, notModified: 0, passedThrough: 0 });
});

test(`an entry no snapshot has rewritten for ${UNUSED_DAYS} days is removed when a runner starts`, (t) => {
  const { directory, runner } = setup(t, {
    "repos/owner/repo": { value: { id: 1 } },
    "repos/owner/other": { value: {} },
  });
  runner()(["api", "repos/owner/repo"]);
  const [old] = readdirSync(directory);
  const stale = new Date(Date.now() - (UNUSED_DAYS + 1) * 86_400_000);
  utimesSync(join(directory, old), stale, stale);
  runner()(["api", "repos/owner/other"]);

  assert.equal(readdirSync(directory).includes(old), false);
  assert.equal(readdirSync(directory).length, 1);
});

test("the store folder is the named one, none when turned off, and the local cache folder by default", () => {
  assert.equal(cacheDirectory({ [CACHE_ENV]: "C:/store" }), "C:/store");
  assert.equal(cacheDirectory({ [CACHE_ENV]: "off" }), null);
  assert.equal(cacheDirectory({ LOCALAPPDATA: "C:/Local" }), join("C:/Local", "dod-guard", "github-etags"));
  assert.equal(cacheDirectory({ XDG_CACHE_HOME: "/cache" }), join("/cache", "dod-guard", "github-etags"));
});

// The whole closure snapshot of the healthy fixture, built twice through conditional reads.
function fixtureBuild(t) {
  const fixture = fixtureRoutes();
  const graphql = fakeRest(fixture).runner;
  const directory = storeFolder(t);
  const github = fakeGitHub(githubRoutes(fixture), { passThrough: (args) => graphql(args, [0]) });
  return () => {
    const runner = conditionalRunner({ directory, spawn: github.spawn });
    return { snapshot: buildClosureSnapshot({ repository: REPO, runner }), requests: runner.requests };
  };
}

test("a second snapshot of an unchanged project equals the first and GitHub charges none of its REST reads", (t) => {
  const build = fixtureBuild(t);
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
  const fixture = fixtureRoutes();
  const github = fakeGitHub(githubRoutes(fixture), { passThrough: (args) => fakeRest(fixture).runner(args, [0]) });
  const directory = storeFolder(t);
  const runner = conditionalRunner({ directory, spawn: github.spawn });

  const summary = COMMANDS.snapshot({ repository: REPO, output }, runner);

  assert.deepEqual(summary.requests, runner.requests);
  assert.equal(summary.requests.passedThrough, 1);
});

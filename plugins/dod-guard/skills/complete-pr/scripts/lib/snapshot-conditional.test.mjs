// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: The tests list what a store folder holds.
import { readdirSync } from "node:fs";
// biome-ignore lint/correctness/noNodejsModules: The tests join the expected store folders.
import { join } from "node:path";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { CACHE_ENV, cacheDirectory } from "./snapshot-conditional.mjs";
import { conditionalSetup } from "./snapshot-conditional.test-support.mjs";
import { PRUNE_MARK } from "./snapshot-etag-store.mjs";

const conditional = (args) => args[2] === "--header";

test("a second read of an unchanged resource is answered 304 and returns the stored body uncharged", (t) => {
  const { github, runner } = conditionalSetup(t, { "repos/owner/repo": { value: { full_name: "owner/repo" } } });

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
  const { runner } = conditionalSetup(t, routes);

  runner()(["api", "repos/owner/repo"]);
  routes["repos/owner/repo"].value = { open_issues: 2 };
  const changed = runner();

  assert.equal(changed(["api", "repos/owner/repo"]).stdout, '{"open_issues":2}');
  assert.deepEqual(changed.requests, { charged: 1, notModified: 0, passedThrough: 0 });
  const after = runner();
  assert.equal(after(["api", "repos/owner/repo"]).stdout, '{"open_issues":2}');
  assert.deepEqual(after.requests, { charged: 0, notModified: 1, passedThrough: 0 });
});

test("a 404 is gh's own absence for a caller that accepts exit 1, and gh's text for one that does not", (t) => {
  const read = conditionalSetup(t, {}).runner();

  const absent = read(["api", "repos/owner/repo/branches/master/protection/required_status_checks"], [0, 1]);
  assert.equal(absent.status, 1);
  assert.match(absent.stderr, /HTTP 404/u);
  assert.throws(() => read(["api", "repos/owner/repo/issues/9"]), /gh: Not Found \(HTTP 404\)/u);
  assert.deepEqual(read.requests, { charged: 2, notModified: 0, passedThrough: 0 });
});

test("a read that never reached GitHub fails with gh's text, so the snapshot's retry can recognize it", (t) => {
  const failure = { status: 1, stderr: "error connecting to api.github.com" };
  const read = conditionalSetup(t, { "repos/owner/repo": { failure } }).runner();

  assert.throws(() => read(["api", "repos/owner/repo"]), /^Error: error connecting to api\.github\.com$/u);
  assert.deepEqual(read.requests, { charged: 0, notModified: 0, passedThrough: 0 });
});

test("GraphQL reads and writes go to gh exactly as asked, with nothing stored", (t) => {
  const { directory, github, runner } = conditionalSetup(t, {});
  const read = runner();
  const graphql = ["api", "graphql", "-f", "query=query { viewer { login } }"];
  const write = ["api", "--method", "PATCH", "repos/owner/repo/issues/7", "-f", "state=closed"];

  read(graphql);
  read(write);

  assert.deepEqual(github.calls, [graphql, write]);
  assert.deepEqual(read.requests, { charged: 0, notModified: 0, passedThrough: 2 });
  assert.deepEqual(
    readdirSync(directory).filter((name) => name !== PRUNE_MARK),
    [],
  );
});

test("the store folder is the named one, none when turned off, and the local cache folder by default", () => {
  assert.equal(cacheDirectory({ [CACHE_ENV]: "C:/store" }), "C:/store");
  assert.equal(cacheDirectory({ [CACHE_ENV]: "off" }), null);
  assert.equal(cacheDirectory({ LOCALAPPDATA: "C:/Local" }), join("C:/Local", "dod-guard", "github-etags"));
  assert.equal(cacheDirectory({ XDG_CACHE_HOME: "/cache" }), join("/cache", "dod-guard", "github-etags"));
});

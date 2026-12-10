// The closure snapshot's pre-read (snapshot-preread.mjs) against the fake GitHub of the conditional-read
// tests: what it confirms, what it leaves for the snapshot's own reads, and how the runner uses it.
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { conditionalRunner } from "./snapshot-conditional.mjs";
import { conditionalSetup } from "./snapshot-conditional.test-support.mjs";
import { etagStore } from "./snapshot-etag-store.mjs";
import { preread } from "./snapshot-preread.mjs";

const REPO = "repos/owner/repo";
const ISSUE = "repos/owner/repo/issues/1";
const read = (runner, url) => runner(["api", url]).stdout;

// A setup whose store already holds the answers of one snapshot that read `urls`.
function warmSetup(t, routes, urls) {
  const setup = conditionalSetup(t, routes);
  const first = setup.runner();
  for (const url of urls) {
    first(["api", url], [0, 1]);
  }
  setup.github.calls.length = 0;
  const run = (args) => Promise.resolve(setup.github.spawn("gh", args));
  const ahead = async (list = urls, options = {}) => {
    const { confirmed, requests } = await preread({ store: etagStore(setup.directory), urls: list, run, ...options });
    return { confirmed: new Map(confirmed), requests };
  };
  const runner = (confirmedAhead) =>
    conditionalRunner({ directory: setup.directory, spawn: setup.github.spawn, ahead: confirmedAhead });
  return { ...setup, ahead, runner };
}

test("an unchanged page is confirmed ahead and then read from the store without a second request", async (t) => {
  const setup = warmSetup(t, { [REPO]: { value: { name: "repo" } } }, [REPO]);

  const ahead = await setup.ahead();
  const runner = setup.runner(ahead);

  assert.equal(read(runner, REPO), '{"name":"repo"}');
  assert.equal(setup.github.calls.length, 1);
  assert.deepEqual(runner.requests, { charged: 0, notModified: 1, passedThrough: 0 });
});

test("a changed page is stored by the pre-read and the snapshot reads the new answer", async (t) => {
  const routes = { [ISSUE]: { value: { state: "open" } } };
  const setup = warmSetup(t, routes, [ISSUE]);
  routes[ISSUE].value = { state: "closed" };

  const ahead = await setup.ahead();
  const runner = setup.runner(ahead);

  assert.equal(read(runner, ISSUE), '{"state":"closed"}');
  assert.equal(setup.github.calls.length, 1);
  assert.deepEqual(runner.requests, { charged: 1, notModified: 0, passedThrough: 0 });
});

test("a page with no stored answer is left for the snapshot's own read", async (t) => {
  const setup = warmSetup(t, { [REPO]: { value: { name: "repo" } }, [ISSUE]: { value: { state: "open" } } }, [REPO]);

  const ahead = await setup.ahead([REPO, ISSUE]);

  assert.deepEqual([...ahead.confirmed.keys()], [REPO]);
  assert.equal(setup.github.calls.length, 1);
});

test("a page GitHub refuses is counted as charged and asked for again by the snapshot", async (t) => {
  const routes = { [ISSUE]: { value: { state: "open" } } };
  const setup = warmSetup(t, routes, [ISSUE]);
  delete routes[ISSUE];

  const ahead = await setup.ahead();
  const runner = setup.runner(ahead);

  assert.equal(ahead.confirmed.size, 0);
  assert.equal(runner(["api", ISSUE], [0, 1]).status, 1);
  assert.deepEqual(runner.requests, { charged: 2, notModified: 0, passedThrough: 0 });
});

test("a gh that never reached GitHub confirms nothing and is not counted", async (t) => {
  const setup = warmSetup(t, { [REPO]: { value: { name: "repo" } } }, [REPO]);
  const unreachable = () => Promise.resolve({ status: null, stdout: "", stderr: "spawn gh ENOENT" });

  const ahead = await setup.ahead([REPO], { run: unreachable });

  assert.equal(ahead.confirmed.size, 0);
  assert.deepEqual(ahead.requests, { charged: 0, notModified: 0 });
});

test("a stored answer another snapshot replaced since the pre-read is asked for as usual", async (t) => {
  const routes = { [ISSUE]: { value: { state: "open" } } };
  const setup = warmSetup(t, routes, [ISSUE]);
  const ahead = await setup.ahead();
  routes[ISSUE].value = { state: "closed" };
  read(setup.runner(), ISSUE);
  setup.github.calls.length = 0;

  const runner = setup.runner(ahead);

  assert.equal(read(runner, ISSUE), '{"state":"closed"}');
  assert.equal(setup.github.calls.length, 1);
});

test("one confirmation answers one read, so a second read of the page asks GitHub", async (t) => {
  const setup = warmSetup(t, { [REPO]: { value: { name: "repo" } } }, [REPO]);
  const runner = setup.runner(await setup.ahead());
  setup.github.calls.length = 0;

  read(runner, REPO);
  read(runner, REPO);

  assert.equal(setup.github.calls.length, 1);
});

test("the pre-read asks for no more pages at a time than its limit", async (t) => {
  const urls = Array.from({ length: 12 }, (_, index) => `repos/owner/repo/issues/${index + 1}`);
  const routes = Object.fromEntries(urls.map((url) => [url, { value: { url } }]));
  const setup = warmSetup(t, routes, urls);
  const open = { now: 0, most: 0 };
  const run = async (args) => {
    open.now += 1;
    open.most = Math.max(open.most, open.now);
    await new Promise((resolve) => setImmediate(resolve));
    open.now -= 1;
    return setup.github.spawn("gh", args);
  };

  const ahead = await setup.ahead(urls, { run, limit: 3 });

  assert.equal(ahead.confirmed.size, urls.length);
  assert.equal(open.most, 3);
});

test("a runner notes every page it reads for the next snapshot's pre-read", (t) => {
  const setup = conditionalSetup(t, {
    [REPO]: { value: { name: "repo" } },
    [`${REPO}/pulls`]: { pages: [[{ number: 1 }]] },
  });
  const runner = setup.runner();

  runner(["api", REPO]);
  runner(["api", "--paginate", "--slurp", `${REPO}/pulls`]);

  assert.deepEqual([...runner.asked], [REPO, `${REPO}/pulls`]);
});

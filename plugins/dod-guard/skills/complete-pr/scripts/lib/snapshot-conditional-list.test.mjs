// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { conditionalSetup } from "./snapshot-conditional.test-support.mjs";

const COMMENTS = "repos/owner/repo/issues/7/comments?per_page=2";
const PAGED = (endpoint) => ["api", "--paginate", "--slurp", endpoint];

test("every page of an unchanged list follows the next link stored with each page, all uncharged", (t) => {
  const { runner } = conditionalSetup(t, { [COMMENTS]: { pages: [[{ id: 1 }, { id: 2 }], [{ id: 3 }]] } });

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
  const { runner } = conditionalSetup(t, routes);

  runner()(PAGED(COMMENTS));
  routes[COMMENTS].pages.push([{ id: 3 }]);
  const grown = runner();

  assert.equal(grown(PAGED(COMMENTS)).stdout, JSON.stringify([[{ id: 1 }, { id: 2 }], [{ id: 3 }]]));
  assert.deepEqual(grown.requests, { charged: 2, notModified: 1, passedThrough: 0 });
});

test("an unchanged last page that is not full ends the list with no further read", (t) => {
  const endpoint = "repos/owner/repo/issues/7/comments?per_page=3";
  const { github, runner } = conditionalSetup(t, { [endpoint]: { pages: [[{ id: 1 }, { id: 2 }]] } });

  runner()(PAGED(endpoint));
  const again = runner();
  again(PAGED(endpoint));

  assert.deepEqual(again.requests, { charged: 0, notModified: 1, passedThrough: 0 });
  assert.equal(github.calls.length, 2);
});

test("a later page whose stored link no longer reads leaves the whole list to gh's own paging", (t) => {
  const routes = { [COMMENTS]: { pages: [[{ id: 1 }, { id: 2 }], [{ id: 3 }]] } };
  const slurped = JSON.stringify([[{ id: 1 }, { id: 2 }], [{ id: 3 }]]);
  const passThrough = () => ({ status: 0, stdout: slurped, stderr: "" });
  const { github, runner } = conditionalSetup(t, routes, { passThrough });

  runner()(PAGED(COMMENTS));
  routes[COMMENTS].failPages = [1];
  const fallen = runner();

  assert.equal(fallen(PAGED(COMMENTS)).stdout, slurped);
  assert.deepEqual(github.calls.at(-1), PAGED(COMMENTS));
  assert.deepEqual(fallen.requests, { charged: 3, notModified: 1, passedThrough: 0 });
});

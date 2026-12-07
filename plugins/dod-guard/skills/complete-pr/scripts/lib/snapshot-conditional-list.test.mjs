// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: The tests rewrite a stored entry's next link.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
// biome-ignore lint/correctness/noNodejsModules: The tests join the store folder and its file names.
import { join } from "node:path";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { conditionalSetup } from "./snapshot-conditional.test-support.mjs";
import { PRUNE_MARK } from "./snapshot-etag-store.mjs";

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

// Points the stored first page of the comments list at a next link GitHub no longer serves.
function breakStoredLink(directory) {
  for (const name of readdirSync(directory).filter((file) => file !== PRUNE_MARK)) {
    const file = join(directory, name);
    const entry = JSON.parse(readFileSync(file, "utf8"));
    if (entry.url === COMMENTS) {
      writeFileSync(file, JSON.stringify({ ...entry, next: "https://api.github.com/repos/owner/repo/gone?page=2" }));
    }
  }
}

test("a stored link that no longer reads makes one full read, which stores working links again", (t) => {
  const routes = { [COMMENTS]: { pages: [[{ id: 1 }, { id: 2 }], [{ id: 3 }]] } };
  const { directory, runner } = conditionalSetup(t, routes);
  runner()(PAGED(COMMENTS));
  breakStoredLink(directory);

  const repaired = runner();
  const read = repaired(PAGED(COMMENTS)).stdout;
  const after = runner();

  assert.equal(read, JSON.stringify([[{ id: 1 }, { id: 2 }], [{ id: 3 }]]));
  assert.deepEqual(repaired.requests, { charged: 3, notModified: 1, passedThrough: 0 });
  assert.equal(after(PAGED(COMMENTS)).stdout, read);
  assert.deepEqual(after.requests, { charged: 0, notModified: 2, passedThrough: 0 });
});

test("a later page that fails again in the full read fails the list with gh's text", (t) => {
  const routes = { [COMMENTS]: { pages: [[{ id: 1 }, { id: 2 }], [{ id: 3 }]] } };
  const { runner } = conditionalSetup(t, routes);
  runner()(PAGED(COMMENTS));
  routes[COMMENTS].failPages = [1];

  const failing = runner();

  assert.throws(() => failing(PAGED(COMMENTS)), /gh: Bad Request \(HTTP 400\)/u);
  assert.deepEqual(failing.requests, { charged: 3, notModified: 1, passedThrough: 0 });
});

// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: The tests damage and age the stored entry files.
import { readdirSync, statSync, utimesSync, writeFileSync } from "node:fs";
// biome-ignore lint/correctness/noNodejsModules: The tests join the store folder and its file names.
import { join } from "node:path";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { conditionalSetup } from "./snapshot-conditional.test-support.mjs";
import { PRUNE_MARK, UNUSED_DAYS } from "./snapshot-etag-store.mjs";

const DAY_MS = 86_400_000;
const entries = (directory) => readdirSync(directory).filter((name) => name !== PRUNE_MARK);
const age = (file, days) => {
  const then = new Date(Date.now() - days * DAY_MS);
  utimesSync(file, then, then);
};

test("a damaged stored entry reads as a miss and is replaced", (t) => {
  const { directory, github, runner } = conditionalSetup(t, { "repos/owner/repo": { value: { id: 1 } } });
  runner()(["api", "repos/owner/repo"]);
  const [file] = entries(directory);
  writeFileSync(join(directory, file), "{not json");

  const read = runner();

  assert.equal(read(["api", "repos/owner/repo"]).stdout, '{"id":1}');
  assert.equal(github.calls.at(-1)[2], "repos/owner/repo");
  assert.deepEqual(read.requests, { charged: 1, notModified: 0, passedThrough: 0 });
});

test(`an entry no snapshot has used for ${UNUSED_DAYS} days is removed by the day's first prune`, (t) => {
  const routes = { "repos/owner/repo": { value: { id: 1 } }, "repos/owner/other": { value: {} } };
  const { directory, runner } = conditionalSetup(t, routes);
  runner()(["api", "repos/owner/repo"]);
  const [old] = entries(directory);
  age(join(directory, old), UNUSED_DAYS + 1);
  runner()(["api", "repos/owner/other"]);
  assert.equal(entries(directory).includes(old), true, "a prune already ran today");

  age(join(directory, PRUNE_MARK), 2);
  runner()(["api", "repos/owner/other"]);

  assert.equal(entries(directory).includes(old), false);
  assert.equal(entries(directory).length, 1);
});

test("an entry a 304 confirms counts as used, so the prune keeps it", (t) => {
  const { directory, runner } = conditionalSetup(t, { "repos/owner/repo": { value: { id: 1 } } });
  runner()(["api", "repos/owner/repo"]);
  const [file] = entries(directory);
  age(join(directory, file), UNUSED_DAYS - 1);

  const confirmed = runner();
  confirmed(["api", "repos/owner/repo"]);

  assert.deepEqual(confirmed.requests, { charged: 0, notModified: 1, passedThrough: 0 });
  assert.ok(statSync(join(directory, file)).mtimeMs > Date.now() - DAY_MS);
});

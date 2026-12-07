// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: The tests damage and age the stored entry files.
import { readdirSync, utimesSync, writeFileSync } from "node:fs";
// biome-ignore lint/correctness/noNodejsModules: The tests join the store folder and its file names.
import { join } from "node:path";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { conditionalSetup } from "./snapshot-conditional.test-support.mjs";
import { UNUSED_DAYS } from "./snapshot-etag-store.mjs";

test("a damaged stored entry reads as a miss and is replaced", (t) => {
  const { directory, github, runner } = conditionalSetup(t, { "repos/owner/repo": { value: { id: 1 } } });
  runner()(["api", "repos/owner/repo"]);
  const [file] = readdirSync(directory);
  writeFileSync(join(directory, file), "{not json");

  const read = runner();

  assert.equal(read(["api", "repos/owner/repo"]).stdout, '{"id":1}');
  assert.equal(github.calls.at(-1)[2], "repos/owner/repo");
  assert.deepEqual(read.requests, { charged: 1, notModified: 0, passedThrough: 0 });
});

test(`an entry no snapshot has rewritten for ${UNUSED_DAYS} days is removed when a runner starts`, (t) => {
  const routes = { "repos/owner/repo": { value: { id: 1 } }, "repos/owner/other": { value: {} } };
  const { directory, runner } = conditionalSetup(t, routes);
  runner()(["api", "repos/owner/repo"]);
  const [old] = readdirSync(directory);
  const stale = new Date(Date.now() - (UNUSED_DAYS + 1) * 86_400_000);
  utimesSync(join(directory, old), stale, stale);
  runner()(["api", "repos/owner/other"]);

  assert.equal(readdirSync(directory).includes(old), false);
  assert.equal(readdirSync(directory).length, 1);
});

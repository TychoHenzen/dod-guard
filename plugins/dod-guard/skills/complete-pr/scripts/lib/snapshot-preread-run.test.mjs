// How the snapshot command starts its pre-read and keeps the list of pages for the next one
// (snapshot-preread-run.mjs, snapshot-preread-urls.mjs, and snapshotRunner in snapshot-conditional.mjs).
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: Each test keeps its store in its own temporary folder.
import { mkdtempSync, rmSync } from "node:fs";
// biome-ignore lint/correctness/noNodejsModules: Each test keeps its store in its own temporary folder.
import { tmpdir } from "node:os";
// biome-ignore lint/correctness/noNodejsModules: Each test keeps its store in its own temporary folder.
import { join } from "node:path";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { COMMANDS } from "./closure-commands.mjs";
import { fakeRest } from "./closure-snapshot.test-support.mjs";
import { fixtureRoutes } from "./fixtures/closure-snapshot-routes.mjs";
import { REPO } from "./fixtures/rest-shapes.mjs";
import { CACHE_ENV, snapshotRunner } from "./snapshot-conditional.mjs";
import { nothingConfirmed, prereadConfirmed } from "./snapshot-preread-run.mjs";
import { readUrls, writeUrls } from "./snapshot-preread-urls.mjs";

function scratch(t) {
  const directory = mkdtempSync(join(tmpdir(), "preread-run-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

test("the pre-read's printed result becomes the pages confirmed and the requests counted", () => {
  const printed = {
    confirmed: [["repos/o/r", { etag: 'W/"1"', unchanged: true }]],
    requests: { charged: 2, notModified: 5 },
  };
  const calls = [];
  const spawn = (command, args) => {
    calls.push([command, ...args]);
    return { status: 0, stdout: JSON.stringify(printed) };
  };

  const ahead = prereadConfirmed({ directory: "store", repository: "o/r", spawn });

  assert.deepEqual([...ahead.confirmed], printed.confirmed);
  assert.deepEqual(ahead.requests, printed.requests);
  assert.deepEqual(calls[0].slice(-2), ["--directory=store", "--repository=o/r"]);
});

test("a pre-read that failed or printed nothing confirms nothing", () => {
  for (const stdout of ["", "not json", "{}", '{"confirmed":5,"requests":{}}']) {
    const ahead = prereadConfirmed({ directory: "store", repository: "o/r", spawn: () => ({ status: 1, stdout }) });

    assert.deepEqual(ahead, nothingConfirmed(), stdout);
  }
});

test("the list of pages is kept per repository, whatever the case of its name", (t) => {
  const directory = scratch(t);

  writeUrls(directory, "Owner/Repo", ["repos/Owner/Repo", "repos/Owner/Repo/pulls"]);
  writeUrls(directory, "owner/other", ["repos/owner/other"]);

  assert.deepEqual(readUrls(directory, "owner/repo"), ["repos/Owner/Repo", "repos/Owner/Repo/pulls"]);
  assert.deepEqual(readUrls(directory, "owner/other"), ["repos/owner/other"]);
});

test("a list that is missing or damaged reads as empty", (t) => {
  const directory = scratch(t);
  assert.deepEqual(readUrls(directory, "owner/repo"), []);

  writeUrls(directory, "owner/damaged", { not: "a list" });
  assert.deepEqual(readUrls(directory, "owner/damaged"), []);

  writeUrls(directory, "owner/mixed", ["repos/owner/mixed", 7, null]);
  assert.deepEqual(readUrls(directory, "owner/mixed"), ["repos/owner/mixed"]);
});

test("the snapshot's runner confirms the repository's pages ahead and remembers the pages it read", (t) => {
  const directory = scratch(t);
  const asked = [];
  const confirm = (request) => {
    asked.push(request);
    return nothingConfirmed();
  };

  const runner = snapshotRunner({ env: { [CACHE_ENV]: directory }, repository: "owner/repo", confirm });
  runner.asked.add("repos/owner/repo");
  runner.remember();

  assert.deepEqual(asked, [{ directory, repository: "owner/repo" }]);
  assert.deepEqual(readUrls(directory, "owner/repo"), ["repos/owner/repo"]);
});

test("with the store turned off there is no pre-read and nothing to remember", () => {
  const confirm = () => assert.fail("the pre-read must not run");

  const runner = snapshotRunner({ env: { [CACHE_ENV]: "off" }, repository: "owner/repo", confirm });

  assert.equal(runner.remember, undefined);
});

test("the snapshot command saves the list of pages only after the snapshot is written", (t) => {
  const output = join(scratch(t), "snapshot.json");
  const healthy = fakeRest(fixtureRoutes()).runner;
  const remembered = [];
  const runner = (...args) => healthy(...args);
  runner.remember = () => remembered.push(true);

  COMMANDS.snapshot({ repository: REPO, output }, runner);
  assert.deepEqual(remembered, [true]);

  const failing = () => {
    throw new Error("read failed");
  };
  failing.remember = () => remembered.push(true);
  assert.throws(() => COMMANDS.snapshot({ repository: REPO, output }, failing));
  assert.deepEqual(remembered, [true]);
});

// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { test } from "node:test";
import { runCli } from "./handoff-build.mjs";
import { build, evidenceFor } from "./testing/handoff-build-harness.mjs";

test("refuses an unreadable body", async () => {
  const { code, err } = await build(evidenceFor(), "## Summary\n\nno notes here\n");
  assert.equal(code, 1);
  assert.ok(err.includes("body has no ## Implementation notes section"), err);
});

test("usage", () => {
  const discard = { write: (chunk) => chunk.length };
  let err = "";
  const stderr = {
    write: (chunk) => {
      err += chunk;
    },
  };
  const none = runCli([], { stdout: discard, stderr });
  assert.equal(none, 2);
  assert.ok(err.includes("handoff-build.mjs --body-file"), err);

  err = "";
  const bare = runCli(["--head-sha"], { stdout: discard, stderr });
  assert.equal(bare, 2);
  err = "";
  const bareOption = runCli(["--body-file=a", "--evidence-file=b", "--head-sha=c", "--previous-handoff-file"], {
    stdout: discard,
    stderr,
  });
  assert.equal(bareOption, 2);
  assert.ok(err.includes("--previous-handoff-file=<handoff.md> needs a value"), err);
});

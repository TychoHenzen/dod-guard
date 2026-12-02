// biome-ignore-all lint/suspicious/noMisplacedAssertion: the shared restore check runs inside tests
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: The restore check looks for a pending merge.
import { existsSync } from "node:fs";
// biome-ignore lint/correctness/noNodejsModules: The tests address fixture files.
import { join } from "node:path";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { startTriage } from "./conflict-triage.mjs";
import { sh, stopOf, writeFiles } from "./conflict-triage.test-support.mjs";
import { abortOwnMerge } from "./conflict-triage-own-merge.mjs";
import { useFileSubmodules } from "./testing/git-file-protocol.mjs";
import { assetsHead, MISSING_COMMIT } from "./testing/submodule-fixture.mjs";
import { createSubmoduleTriage } from "./testing/submodule-triage-fixture.mjs";

useFileSubmodules();

const GIT_REASON = /Assets|1{40}/;
const EDITED_ASSET = /asset\.txt/;

// The checkout is back at the trusted head with no merge and nothing pending.
function assertRestored(scenario) {
  assert.equal(existsSync(join(scenario.work, ".git", "MERGE_HEAD")), false);
  assert.equal(sh(scenario.work, ["rev-parse", "HEAD"]), scenario.trustedHead);
  assert.equal(assetsHead(scenario.work), scenario.first);
  assert.equal(sh(scenario.work, ["status", "--porcelain"]), "");
}

test("a stop after the merge moves the submodule back with the abort", () => {
  const scenario = createSubmoduleTriage({
    base: { "art/icon.bin": "a\0base" },
    branch: { "art/icon.bin": "a\0branch" },
    master: { "art/icon.bin": "a\0master" },
  });
  try {
    const stop = stopOf(() => startTriage(scenario.git, scenario.input));

    assert.equal(stop.code, "unresolvable_paths");
    assert.equal(stop.details.merge, "aborted");
    assertRestored(scenario);
  } finally {
    scenario.cleanup();
  }
});

test("stops and aborts its merge when git cannot check out the merged submodule commit", () => {
  const scenario = createSubmoduleTriage({ masterAssets: MISSING_COMMIT });
  try {
    const stop = stopOf(() => startTriage(scenario.git, scenario.input));

    assert.equal(stop.code, "submodule_update_failed");
    assert.equal(stop.details.merge, "aborted");
    assert.equal(stop.details.recordedBase, scenario.baseSha);
    assert.match(stop.details.error, GIT_REASON);
    assertRestored(scenario);
  } finally {
    scenario.cleanup();
  }
});

test("abort reports a submodule that keeps its own edits instead of overwriting them", () => {
  const scenario = createSubmoduleTriage();
  try {
    const started = startTriage(scenario.git, scenario.input);
    writeFiles(join(scenario.work, "Assets"), { "asset.txt": "edited inside the submodule\n" });

    assert.equal(abortOwnMerge(scenario.git, started.recordedBase), "aborted-submodules-stale");

    assert.equal(sh(scenario.work, ["rev-parse", "HEAD"]), scenario.trustedHead);
    assert.equal(sh(join(scenario.work, "Assets"), ["show", ":asset.txt"]), "second");
    assert.match(sh(join(scenario.work, "Assets"), ["status", "--porcelain"]), EDITED_ASSET);
  } finally {
    scenario.cleanup();
  }
});

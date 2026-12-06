// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: The dirty test reads the user's file back.
import { readFileSync } from "node:fs";
// biome-ignore lint/correctness/noNodejsModules: The dirty test addresses the user's file.
import { join } from "node:path";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { sh, writeFiles } from "./conflict-triage.test-support.mjs";
import { branchBehindAssetsMove, cleanupIn } from "./testing/cleanup-checkout.mjs";
import { useFileSubmodules } from "./testing/git-file-protocol.mjs";
import { TARGET_BRANCH } from "./testing/local-git-fixture.mjs";
import { assetsHead, createSubmoduleOrigin } from "./testing/submodule-fixture.mjs";

useFileSubmodules();

function head(checkout) {
  return sh(checkout, ["rev-parse", "HEAD"]);
}

// A checkout back on a clean master after origin merged the pushed pull request branch.
function withMergedPullRequest(use) {
  const repos = createSubmoduleOrigin();
  try {
    branchBehindAssetsMove(repos, repos.work);
    sh(repos.work, ["switch", "-q", "master"]);
    use(repos, sh(repos.origin, ["rev-parse", "master"]));
  } finally {
    repos.cleanup();
  }
}

test("fast-forwards a clean default checkout behind origin and deletes the merged branch", () => {
  withMergedPullRequest((repos, merged) => {
    assert.notEqual(head(repos.work), merged);

    const cleanup = cleanupIn(repos.work);

    assert.deepEqual(cleanup, { branch: "deleted", currentCheckout: "fast_forwarded" });
    assert.equal(head(repos.work), merged);
    assert.equal(assetsHead(repos.work), repos.second);
    assert.equal(sh(repos.work, ["status", "--porcelain"]), "");
  });
});

test("fast-forwards when the merged branch is no longer local", () => {
  withMergedPullRequest((repos, merged) => {
    sh(repos.work, ["branch", "-q", "-D", TARGET_BRANCH]);

    const cleanup = cleanupIn(repos.work);

    assert.deepEqual(cleanup, { branch: "already_absent", currentCheckout: "fast_forwarded" });
    assert.equal(head(repos.work), merged);
  });
});

test("leaves a dirty default checkout where it is", () => {
  withMergedPullRequest((repos) => {
    writeFiles(repos.work, { "user-work.txt": "mine\n" });
    const before = head(repos.work);

    const cleanup = cleanupIn(repos.work);

    assert.equal(cleanup.currentCheckout, "unchanged");
    assert.equal(head(repos.work), before);
    assert.equal(readFileSync(join(repos.work, "user-work.txt"), "utf8"), "mine\n");
  });
});

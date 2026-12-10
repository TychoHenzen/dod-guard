// Refusals of base-merge-chain.mjs over a real repository. New work, a merge that edits the pull request's own files
// or resolves a conflict, a merge of another branch and a rewritten branch all stop the run before the merge.
// biome-ignore-all lint/correctness/noNodejsModules: node:test drives a real repository and writes into it
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { commitAt, git, withDatedRepo } from "../../../lib/harness/dated-repo.mjs";
import { checkpointRows } from "../../next-ticket/scripts/testing/handoff-proof-harness.mjs";
import {
  advanceBase,
  BRANCH,
  classify,
  DATES,
  refusedWith,
  startScenario,
  updateBranch,
} from "./lib/harness/base-merge-repo.mjs";

// Commits what the merge left in the index and the working tree, after the test's own edit.
function finishMerge(root, file, text) {
  fs.writeFileSync(path.join(root, file), text);
  git(root, ["add", file]);
  git(root, ["commit", "-q", "--no-edit"]);
  return git(root, ["rev-parse", "HEAD"]);
}

test("a commit of new work after the update is refused", async () => {
  await withDatedRepo((root) => {
    const { checkpointHead } = startScenario(root);
    updateBranch(root);
    const head = commitAt(root, DATES.newWork, { "src/feature.txt": "unreviewed\n" });
    const result = classify(root, head, checkpointRows(checkpointHead));
    assert.ok(refusedWith(result, `commit ${head} is not a merge of two parents`), JSON.stringify(result));
  });
});

test("a merge that also edits the pull request's own files is refused", async () => {
  await withDatedRepo((root) => {
    const { checkpointHead } = startScenario(root);
    git(root, ["merge", "-q", "--no-ff", "--no-commit", "main"]);
    const head = finishMerge(root, "src/feature.txt", "edited in the merge\n");
    const result = classify(root, head, checkpointRows(checkpointHead));
    assert.ok(refusedWith(result, "changes the pull request's own work"), JSON.stringify(result));
  });
});

test("a merge whose conflict was resolved by hand is refused and left to conflict triage", async () => {
  await withDatedRepo((root) => {
    const { checkpointHead } = startScenario(root, { "shared.txt": "one\nbranch two\nthree\n" });
    advanceBase(root, DATES.baseMovesAgain, { "shared.txt": "one\nbase two\nthree\n" });
    assert.throws(() => git(root, ["merge", "-q", "--no-ff", "--no-edit", "main"]));
    const head = finishMerge(root, "shared.txt", "one\nboth twos\nthree\n");
    const result = classify(root, head, checkpointRows(checkpointHead));
    assert.ok(refusedWith(result, "conflicts, so conflict triage handles it"), JSON.stringify(result));
  });
});

test("a merge of a branch that is not on the base is refused", async () => {
  await withDatedRepo((root) => {
    const { checkpointHead } = startScenario(root);
    git(root, ["checkout", "-q", "-b", "side", "main"]);
    const side = commitAt(root, DATES.baseMovesAgain, { "side.txt": "side\n" });
    git(root, ["checkout", "-q", BRANCH]);
    git(root, ["merge", "-q", "--no-ff", "--no-edit", "side"]);
    const head = git(root, ["rev-parse", "HEAD"]);
    const result = classify(root, head, checkpointRows(checkpointHead));
    assert.ok(refusedWith(result, `brings in ${side}, which is not on origin/main`), JSON.stringify(result));
  });
});

test("a rewritten branch that no longer carries the checkpoint commit is refused", async () => {
  await withDatedRepo((root) => {
    const { checkpointHead } = startScenario(root);
    git(root, ["checkout", "-q", "-B", BRANCH, "main"]);
    const head = commitAt(root, DATES.newWork, { "src/feature.txt": "rebased\n" });
    const result = classify(root, head, checkpointRows(checkpointHead));
    assert.ok(refusedWith(result, `does not descend from ${checkpointHead}`), JSON.stringify(result));
  });
});

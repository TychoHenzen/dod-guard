// Tests for base-merge-chain.mjs over a real repository. A head that "Update branch" moved, once or twice, qualifies,
// and the handoff rebound at it passes the finalization proof. New work, an edited or conflicted merge, a merge of
// another branch and a rewritten branch are refused, so the run still stops before the merge.
// biome-ignore-all lint/correctness/noNodejsModules: node:test drives a real repository and temporary handoff files
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { commitAt, git, withDatedRepo } from "../../../lib/harness/dated-repo.mjs";
import {
  buildHandoff,
  checkpointRows,
  gate,
  ROWS_904,
  withCheckpoint,
} from "../../next-ticket/scripts/testing/handoff-proof-harness.mjs";
import { runCli } from "./base-merge-chain.mjs";

const BRANCH = "codex/1400-update-branch";
const DATES = {
  base: "2026-01-01T00:00:00Z",
  branch: "2026-01-02T00:00:00Z",
  baseMoves: "2026-01-03T00:00:00Z",
  baseMovesAgain: "2026-01-04T00:00:00Z",
  newWork: "2026-01-05T00:00:00Z",
};
const MISSING_COMMIT = "ffffffffffffffffffffffffffffffffffffffff";
const UNMOVED_EXIT = 3;
const UPDATE_MESSAGE = /by 1 merge\(s\) of origin\/main that change none of the pull request's own work/u;
const FETCH_HINT = /is not a commit in this checkout; fetch the pull request head and base first/u;
const USAGE_LINE = /^usage: base-merge-chain\.mjs/u;

// Adds a commit to main and moves origin/main to it, as a merged pull request would, then returns to the branch.
function advanceBase(root, date, files) {
  git(root, ["checkout", "-q", "main"]);
  const tip = commitAt(root, date, files);
  git(root, ["update-ref", "refs/remotes/origin/main", tip]);
  git(root, ["checkout", "-q", BRANCH]);
  return tip;
}

// main holds two files and the branch adds its own work, the commit the checkpoint names. Then main moves on.
function startScenario(root, branchFiles = { "src/feature.txt": "feature\n" }) {
  commitAt(root, DATES.base, { "README.md": "readme\n", "shared.txt": "one\ntwo\nthree\n" });
  git(root, ["checkout", "-q", "-b", BRANCH]);
  const checkpointHead = commitAt(root, DATES.branch, branchFiles);
  const baseTip = advanceBase(root, DATES.baseMoves, { "docs/base.txt": "base\n" });
  return { checkpointHead, baseTip };
}

// What "Update branch" on the pull request page does: a merge of the base tip with no edit of its own.
function updateBranch(root) {
  git(root, ["merge", "-q", "--no-ff", "--no-edit", "main"]);
  return git(root, ["rev-parse", "HEAD"]);
}

function collector() {
  const chunks = [];
  return { write: (text) => chunks.push(text), text: () => chunks.join("") };
}

// rows null writes a handoff with no ## Preflight checkpoint.
function handoffText(rows) {
  const handoff = buildHandoff(ROWS_904);
  if (rows === null) {
    return handoff;
  }
  return withCheckpoint(handoff, rows);
}

function classify(root, headSha, rows) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "base-merge-chain-"));
  try {
    const handoffFile = path.join(dir, "handoff.md");
    fs.writeFileSync(handoffFile, handoffText(rows));
    const stdout = collector();
    const stderr = collector();
    const argv = [`--handoff-file=${handoffFile}`, `--head-sha=${headSha}`, "--base-ref=origin/main"];
    const status = runCli([...argv, `--repo-dir=${root}`], { stdout, stderr });
    return { status, json: JSON.parse(stdout.text() || "null"), stderr: stderr.text() };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// True when the check exited 1 with a refusal whose reasons hold the text.
function refusedWith(result, reason) {
  const reasons = result.json?.reasons ?? [];
  return result.status === 1 && result.json.outcome === "refused" && reasons.some((text) => text.includes(reason));
}

test("E1: a head that Update branch moved qualifies, naming the merge and both its parents", async () => {
  await withDatedRepo((root) => {
    const { baseTip, checkpointHead } = startScenario(root);
    const head = updateBranch(root);
    const result = classify(root, head, checkpointRows(checkpointHead));
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.json.outcome, "base-merges");
    assert.deepEqual(result.json.merges, [{ sha: head, chainParent: checkpointHead, baseParent: baseTip }]);
    assert.match(result.json.message, UPDATE_MESSAGE);
  });
});

test("E1: the finalization proof refuses the old checkpoint at the moved head and verifies once both are rebound", async () => {
  await withDatedRepo(async (root) => {
    const { checkpointHead } = startScenario(root);
    const head = updateBranch(root);
    const handoff = buildHandoff(ROWS_904.map((row) => ({ ...row, headSha: head })));
    const stale = await gate("finalization", { handoff, head, checkpoint: checkpointRows(checkpointHead) });
    assert.equal(stale.status, 1);
    const staleLine = `required context build-test is bound to ${checkpointHead}, expected ${head}`;
    assert.ok(stale.json.remainder.includes(staleLine), JSON.stringify(stale.json));
    const verified = await gate("finalization", { handoff, head });
    assert.deepEqual(verified, { status: 0, json: { outcome: "verified", remainder: [] } });
  });
});

test("two updates in a row qualify as one chain", async () => {
  await withDatedRepo((root) => {
    const { baseTip, checkpointHead } = startScenario(root);
    const first = updateBranch(root);
    const secondTip = advanceBase(root, DATES.baseMovesAgain, { "docs/later.txt": "later\n" });
    const second = updateBranch(root);
    const result = classify(root, second, checkpointRows(checkpointHead));
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(result.json.merges, [
      { sha: first, chainParent: checkpointHead, baseParent: baseTip },
      { sha: second, chainParent: first, baseParent: secondTip },
    ]);
  });
});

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
    fs.writeFileSync(path.join(root, "src/feature.txt"), "edited in the merge\n");
    git(root, ["add", "src/feature.txt"]);
    git(root, ["commit", "-q", "--no-edit"]);
    const head = git(root, ["rev-parse", "HEAD"]);
    const result = classify(root, head, checkpointRows(checkpointHead));
    assert.ok(refusedWith(result, "changes the pull request's own work"), JSON.stringify(result));
  });
});

test("a merge whose conflict was resolved by hand is refused and left to conflict triage", async () => {
  await withDatedRepo((root) => {
    const { checkpointHead } = startScenario(root, { "shared.txt": "one\nbranch two\nthree\n" });
    advanceBase(root, DATES.baseMovesAgain, { "shared.txt": "one\nbase two\nthree\n" });
    assert.throws(() => git(root, ["merge", "-q", "--no-ff", "--no-edit", "main"]));
    fs.writeFileSync(path.join(root, "shared.txt"), "one\nboth twos\nthree\n");
    git(root, ["add", "shared.txt"]);
    git(root, ["commit", "-q", "--no-edit"]);
    const head = git(root, ["rev-parse", "HEAD"]);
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

test("a checkpoint at the head is unmoved, and one naming two commits or none is refused", async () => {
  await withDatedRepo((root) => {
    const { checkpointHead } = startScenario(root);
    const head = updateBranch(root);
    const unmoved = classify(root, head, checkpointRows(head));
    assert.deepEqual([unmoved.status, unmoved.json.outcome], [UNMOVED_EXIT, "unmoved"], unmoved.stderr);
    const [build] = checkpointRows(checkpointHead);
    const [, guard] = checkpointRows(head);
    const mixed = classify(root, head, [build, guard]);
    assert.ok(refusedWith(mixed, "the checkpoint rows name 2 commits"), JSON.stringify(mixed));
    const none = classify(root, head, null);
    assert.ok(refusedWith(none, "the handoff has no ## Preflight checkpoint"), JSON.stringify(none));
  });
});

test("a commit the checkout lacks and a missing flag exit 2", async () => {
  await withDatedRepo((root) => {
    const { checkpointHead } = startScenario(root);
    const missing = classify(root, MISSING_COMMIT, checkpointRows(checkpointHead));
    assert.equal(missing.status, 2);
    assert.match(missing.stderr, FETCH_HINT);
    const stderr = collector();
    assert.equal(runCli(["--head-sha=abc"], { stdout: collector(), stderr }), 2);
    assert.match(stderr.text(), USAGE_LINE);
  });
});

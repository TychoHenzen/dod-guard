// Tests for base-merge-chain.mjs over a real repository: a head that "Update branch" moved, once or twice, qualifies,
// and the handoff rebound at it passes the finalization proof. base-merge-chain.refusals.test.mjs holds the refusals.
// biome-ignore-all lint/correctness/noNodejsModules: node:test and node:assert are the test harness
import assert from "node:assert/strict";
import { test } from "node:test";
import { withDatedRepo } from "../../../lib/harness/dated-repo.mjs";
import {
  buildHandoff,
  checkpointRows,
  gate,
  ROWS_904,
} from "../../next-ticket/scripts/testing/handoff-proof-harness.mjs";
import { runCli } from "./base-merge-chain.mjs";
import {
  advanceBase,
  classify,
  collector,
  DATES,
  refusedWith,
  startScenario,
  updateBranch,
} from "./lib/harness/base-merge-repo.mjs";

const MISSING_COMMIT = "ffffffffffffffffffffffffffffffffffffffff";
const UNMOVED_EXIT = 3;
const UPDATE_MESSAGE = /by 1 merge\(s\) of origin\/main that change none of the pull request's own work/u;
const FETCH_HINT = /is not a commit in this checkout; fetch the pull request head and base first/u;
const USAGE_LINE = /^usage: base-merge-chain\.mjs/u;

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

test("E1: finalization refuses the old checkpoint at the moved head and verifies once it is rebound", async () => {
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

import assert from "node:assert/strict";
import test from "node:test";
import { commitAt, git, withDatedRepo } from "../../../../lib/harness/dated-repo.mjs";
import { mergeSquash, requireSquashReadback } from "./guarded-squash.mjs";
import { BASE, BODY, EXCLUDED, HEAD, MERGED, TITLE, TREE } from "./harness/squash-fixture.mjs";
import { requireSquashAllowed } from "./squash-options.mjs";

const options = { squash: true, squashTitle: TITLE, squashBody: BODY, excludeAncestor: EXCLUDED, pushedHead: HEAD };

function mockCompare({ baseContainsExcluded = false, mergedContainsExcluded = false, headContainsBase = true }) {
  const values = new Map([
    [`${EXCLUDED}:${BASE}`, baseContainsExcluded ? 0 : 1],
    [`${EXCLUDED}:${MERGED}`, mergedContainsExcluded ? 0 : 1],
    [`${BASE}:${HEAD}`, headContainsBase ? 0 : 1],
  ]);
  return (from, to) => values.get(`${from}:${to}`) ?? 0;
}

function mock(overrides = {}) {
  const { parent = [BASE], treeSha = TREE, message = `${TITLE}\n\n${BODY}` } = overrides;
  const calls = [];
  let tip = BASE;
  const client = {
    getBaseBranchRef: () => ({ sha: tip }),
    getCommit: (sha) => (sha === HEAD ? { sha, treeSha: TREE } : { sha, treeSha, parents: parent, message }),
    countCommitsBehind: mockCompare(overrides),
    mergePullRequest: (...args) => {
      calls.push(args);
      tip = MERGED;
      return { sha: MERGED, merged: true };
    },
  };
  return { client, calls };
}

const input = { defaultBranch: "main", trustedHead: HEAD, pullNumber: 24, options };

test("squash is not repeated or assumed; invalid base, ancestry, tree or message fails closed", async () => {
  for (const [changes, code, count] of [
    [{ baseContainsExcluded: true }, "squash_excluded_ancestor_on_base", 0],
    [{ headContainsBase: false }, "squash_base_not_in_head", 0],
    [{ parent: [BASE, HEAD] }, "unverified_squash", 1],
    [{ parent: [HEAD] }, "unverified_squash", 1],
    [{ treeSha: EXCLUDED }, "unverified_squash", 1],
    [{ message: "unexpected message" }, "unverified_squash", 1],
    [{ mergedContainsExcluded: true }, "unverified_squash", 1],
  ]) {
    const { client, calls } = mock(changes);
    await assert.rejects(mergeSquash(client, input), { code });
    assert.equal(calls.length, count);
  }
  assert.throws(() => requireSquashAllowed(options, { squashMergeAllowed: false }), { code: "squash_not_allowed" });
  assert.throws(() => requireSquashReadback({ options }, { mergeCommitSha: MERGED }), { code: "unverified_squash" });
  assert.throws(() => requireSquashReadback({ options, squashCommit: MERGED }, { mergeCommitSha: HEAD }), {
    code: "unverified_squash",
  });
});

function commitInfo(root, sha) {
  return {
    sha: git(root, ["rev-parse", sha]),
    treeSha: git(root, ["rev-parse", `${sha}^{tree}`]),
    parents: git(root, ["show", "-s", "--format=%P", sha]).split(" ").filter(Boolean),
    message: git(root, ["show", "-s", "--format=%B", sha]),
  };
}

function scratchClient(root, base, head) {
  function mergePullRequest(_number, expected, method) {
    assert.equal(expected, head);
    assert.deepEqual(method, { method: "squash", title: TITLE, body: BODY });
    const sha = git(root, [
      "commit-tree",
      commitInfo(root, head).treeSha,
      "-p",
      base,
      "-m",
      method.title,
      "-m",
      method.body,
    ]);
    git(root, ["update-ref", "refs/heads/main", sha, base]);
    return { merged: true, sha };
  }
  return {
    getBaseBranchRef: () => ({ sha: git(root, ["rev-parse", "main"]) }),
    countCommitsBehind: (a, b) => Number(git(root, ["rev-list", "--count", `${b}..${a}`])),
    getCommit: (sha) => commitInfo(root, sha),
    mergePullRequest,
  };
}

async function verifyScratchGraph(root) {
  const base = commitAt(root, "2026-01-01T00:00:00Z", { "base.txt": "base" });
  git(root, ["switch", "-q", "-c", "delivery"]);
  const excluded = commitAt(root, "2026-01-02T00:00:00Z", { "discarded.txt": "synthetic intermediate" });
  const head = commitAt(root, "2026-01-03T00:00:00Z", { "discarded.txt": null, "safe.txt": "accepted" });
  const client = scratchClient(root, base, head);
  const merged = await mergeSquash(client, {
    ...input,
    trustedHead: head,
    options: { ...options, excludeAncestor: excluded, pushedHead: head },
  });
  assert.equal(commitInfo(root, merged).treeSha, commitInfo(root, head).treeSha);
  assert.deepEqual(commitInfo(root, merged).parents, [base]);
  assert.ok(client.countCommitsBehind(excluded, merged) > 0);
  assert.equal(commitInfo(root, merged).message, `${TITLE}\n\n${BODY}`);
  assert.equal(git(root, ["rev-parse", "delivery"]), head);
}

test("real scratch Git graph keeps the final tree and clean message, excludes intermediate ancestry", async () => {
  await withDatedRepo(verifyScratchGraph);
});

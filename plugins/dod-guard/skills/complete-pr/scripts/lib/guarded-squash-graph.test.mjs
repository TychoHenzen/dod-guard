import assert from "node:assert/strict";
import test from "node:test";
import { commitAt, git, withDatedRepo } from "../../../../lib/harness/dated-repo.mjs";
import { mergeSquash } from "./guarded-squash.mjs";
import { BODY, EXCLUDED, HEAD, TITLE } from "./harness/squash-fixture.mjs";

const options = { squash: true, squashTitle: TITLE, squashBody: BODY, excludeAncestor: EXCLUDED, pushedHead: HEAD };
const input = { defaultBranch: "main", trustedHead: HEAD, pullNumber: 24, options };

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

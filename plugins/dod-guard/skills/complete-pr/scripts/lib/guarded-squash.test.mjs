import assert from "node:assert/strict";
import test from "node:test";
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

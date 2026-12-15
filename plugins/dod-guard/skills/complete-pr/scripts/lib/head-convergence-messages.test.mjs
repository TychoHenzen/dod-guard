// Pins the whole text of every stop the convergence wait can raise, so a change to
// the helper's layout cannot alter a stop code or a message unnoticed.
import assert from "node:assert/strict";
import test from "node:test";
import { FixtureClient, pull } from "./complete-pr.test-support.mjs";
import { waitForHeadConvergence } from "./head-convergence.mjs";

const headRef = { kind: "head", ref: "refs/pull/24/head", sha: "head-2" };
const mergeRef = { kind: "merge", ref: "refs/pull/24/merge", sha: "merge-ref" };
const observed = "Observed source branch head-2, PR API head head-2, and refs/pull/24/head";

function converge(client, overrides = {}) {
  return waitForHeadConvergence(client, {
    expectedHead: "head-2",
    initialPullRequest: pull({ headSha: "head-2", isDraft: false }),
    options: { headPollLimit: 1, pollMs: 0 },
    repository: client.repositoryDetails,
    ...overrides,
  });
}

function throwingClient(options, name, failure) {
  const client = new FixtureClient(options);
  client[name] = () => {
    throw failure;
  };
  return client;
}

const cases = [
  {
    title: "a moved source branch",
    client: () => new FixtureClient({ sourceRefs: [{ sha: "head-3" }] }),
    code: "head_branch_changed",
    message: "Source branch codex/24-complete-pr moved from head-2 to head-3.",
  },
  {
    title: "a renamed pull request head branch",
    client: () =>
      new FixtureClient({ pulls: [pull({ headBranch: null, isDraft: false })], sourceRefs: [{ sha: "head-2" }] }),
    input: { options: { headPollLimit: 2, pollMs: 0 } },
    code: "head_branch_changed",
    message: "Pull request head branch changed from codex/24-complete-pr to <missing>.",
  },
  {
    title: "a source branch that is gone",
    client: () => new FixtureClient({ sourceRefs: [null] }),
    code: "head_branch_not_found",
    message: "Source branch codex/24-complete-pr no longer exists while converging pull request #24.",
  },
  {
    title: "a merge ref without the head as parent",
    client: () =>
      new FixtureClient({
        commits: { "merge-ref": { parents: ["base-1", "other-head"], sha: "merge-ref" } },
        pullRefs: [[headRef, mergeRef]],
        sourceRefs: [{ sha: "head-2" }],
      }),
    code: "head_merge_ref_mismatch",
    message: "refs/pull/24/merge at merge-ref does not identify head-2 as a source parent.",
  },
  {
    title: "a wait that ends before the refs converge",
    client: () => new FixtureClient({ pullRefs: [[]], sourceRefs: [{ sha: "head-2" }] }),
    code: "head_convergence_timeout",
    message:
      "Pull request #24 did not converge on head-2 after the bounded wait; " +
      "observed source branch head-2, PR API head head-2, and refs/pull/24/head <missing>.",
  },
  {
    title: "a failed temporary-ref read",
    client: () =>
      throwingClient({ sourceRefs: [{ sha: "head-2" }] }, "getPullRequestRefs", new Error("HTTP 503: refs")),
    code: "head_convergence_provider_error",
    message:
      "Failed to read temporary pull-request refs while converging pull request #24 " +
      `on expected synchronized SHA head-2: HTTP 503: refs. ${observed} <unread>.`,
  },
  {
    title: "a failed merge-commit read that throws a non-Error",
    client: () =>
      throwingClient(
        { pullRefs: [[headRef, mergeRef]], sourceRefs: [{ sha: "head-2" }] },
        "getCommit",
        "HTTP 503: commit",
      ),
    code: "head_convergence_provider_error",
    message:
      "Failed to read synthetic merge ref refs/pull/24/merge at merge-ref while converging pull request #24 " +
      `on expected synchronized SHA head-2: HTTP 503: commit. ${observed} head-2.`,
  },
];

for (const { title, client, input, code, message } of cases) {
  test(`stops with the exact ${code} message for ${title}`, async () => {
    await assert.rejects(converge(client(), input), { code, message });
  });
}

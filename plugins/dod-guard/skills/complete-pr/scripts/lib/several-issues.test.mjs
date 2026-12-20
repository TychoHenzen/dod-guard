// The merge helper's own refusal of a pull request that closes several issues on the ordinary route. It must
// hold without the caller having run ordinary-proof.mjs first, and it must read the commit messages the way
// the helper's linked-issue read does.
import assert from "node:assert/strict";
import { test } from "node:test";
import { completePullRequest } from "./complete-pr.mjs";
import { createCompletionRecorder } from "./completion-recorder.mjs";
import { ISSUE, REPO } from "./harness/closure-legacy-fake-gh.mjs";
import { mergingClient, OWN, ownRepository, structuredRecord } from "./harness/cross-repository-merge.mjs";
import { callsNamed, routeOptions } from "./harness/merge-recording.mjs";
import { ordinaryFixture } from "./ordinary.test-support.mjs";

const SEVERAL_ISSUES =
  /^Pull request #\d+ closes #61 and #63 in o\/r, and a pull request may close only one issue\. Split it/;

const ordinaryRoute = () =>
  createCompletionRecorder(
    { handoffFile: null, ordinary: true, repository: REPO },
    ordinaryFixture({ merged: true }).runner,
  );

test("the ordinary route stops before the merge when the body closes two issues of its own repository", async () => {
  const client = mergingClient(REPO, "Closes #61\nCloses #63\n");

  await assert.rejects(completePullRequest(client, routeOptions(ordinaryRoute())), {
    code: "several_linked_issues",
    message: SEVERAL_ISSUES,
  });
  assert.deepEqual(callsNamed(client, "mergePullRequest"), []);
});

test("the ordinary route merges a pull request that names the same issue twice", async () => {
  const client = mergingClient(REPO, "Closes #61\nFixes #61\n");

  const result = await completePullRequest(client, routeOptions(ordinaryRoute()));

  assert.equal(result.branch, "deleted");
  assert.deepEqual(
    result.linkedIssues.map(({ number }) => number),
    [ISSUE],
  );
});

test("the structured route still merges a pull request that closes several issues", async () => {
  const client = mergingClient(OWN, "Closes #12, closes #84");

  const result = await completePullRequest(client, routeOptions(structuredRecord(ownRepository().runner)));

  assert.equal(result.linkedIssues.length, 2);
});

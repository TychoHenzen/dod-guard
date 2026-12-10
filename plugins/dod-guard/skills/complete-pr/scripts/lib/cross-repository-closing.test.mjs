// A pull request that also closes an issue in another repository: the merge helper records completion only on
// the closing issues of its own repository, on both delivery routes and on merged recovery, and names the other
// repository's issue in its result as skipped. Issue #1413.
// biome-ignore-all lint/correctness/noNodejsModules: node:test and node:assert are the test harness
import assert from "node:assert/strict";
import { test } from "node:test";
import { ISSUE, REPO } from "./closure-legacy.fake-gh.mjs";
import { completePullRequest } from "./complete-pr.mjs";
import { createCompletionRecorder } from "./completion-recorder.mjs";
import {
  closed,
  commentWrites,
  mergingClient,
  OTHER,
  OWN,
  OWN_ISSUE,
  ownRepository,
  records,
  SHARED_NUMBER,
  structuredRecord,
} from "./harness/cross-repository-merge.mjs";
import { routeOptions } from "./harness/merge-recording.mjs";
import { recoverMergedPullRequest } from "./merged-recovery.mjs";
import { ordinaryFixture } from "./ordinary.test-support.mjs";

const SKIPPED = [{ issue: `${OTHER}#${SHARED_NUMBER}`, reason: "the issue belongs to another repository" }];

test("E1: the structured route records #12, writes nothing on its own #84, and names other#84 as skipped", async () => {
  const github = ownRepository();
  const client = mergingClient(OWN, [closed(OWN, OWN_ISSUE), closed(OTHER, SHARED_NUMBER)]);

  const result = await completePullRequest(client, routeOptions(structuredRecord(github.runner)));

  assert.deepEqual(result.completion.records, [{ issue: OWN_ISSUE, action: "posted" }]);
  assert.equal(records(github, OWN_ISSUE).length, 1);
  assert.deepEqual(github.state.issues.get(SHARED_NUMBER).comments, []);
  assert.deepEqual(commentWrites(github, SHARED_NUMBER), []);
  assert.deepEqual(result.skippedIssues, SKIPPED);
  assert.equal(result.branch, "deleted");
});

test("E2: the ordinary route records its own issue, ends without a stop, and names other#84 as skipped", async () => {
  const fixture = ordinaryFixture({ merged: true });
  const completion = createCompletionRecorder({ handoffFile: null, ordinary: true, repository: REPO }, fixture.runner);
  const client = mergingClient(REPO, [closed(REPO, ISSUE), closed(OTHER, SHARED_NUMBER)]);

  const result = await completePullRequest(client, routeOptions(completion));

  assert.deepEqual(result.completion, { records: [{ issue: ISSUE, action: "posted" }], ordinary: true });
  assert.deepEqual(fixture.state.writes, [{ method: "POST", endpoint: `repos/${REPO}/issues/${ISSUE}/comments` }]);
  assert.deepEqual(result.skippedIssues, SKIPPED);
  assert.equal(result.branch, "deleted");
});

test("Keeps: a pull request closing several issues of its own repository writes one record on each", async () => {
  const github = ownRepository();
  const client = mergingClient(OWN, [closed(OWN, OWN_ISSUE), closed(OWN, SHARED_NUMBER)]);

  const result = await completePullRequest(client, routeOptions(structuredRecord(github.runner)));

  assert.deepEqual(result.completion.records, [
    { issue: OWN_ISSUE, action: "posted" },
    { issue: SHARED_NUMBER, action: "posted" },
  ]);
  assert.deepEqual([records(github, OWN_ISSUE).length, records(github, SHARED_NUMBER).length], [1, 1]);
});

test("merged recovery checks the Project and records only its own repository's closing issue", async () => {
  const github = ownRepository();
  const statusReads = [];
  const client = mergingClient(OWN, [closed(OWN, OWN_ISSUE), closed(OTHER, SHARED_NUMBER)], { alreadyMerged: true });
  client.projectStatusReader = (number) => {
    statusReads.push(number);
    return ["Done"];
  };

  const result = await recoverMergedPullRequest(client, routeOptions(structuredRecord(github.runner)));

  assert.deepEqual(statusReads, [OWN_ISSUE]);
  assert.deepEqual(result.completion.records, [{ issue: OWN_ISSUE, action: "posted" }]);
  assert.deepEqual(github.state.issues.get(SHARED_NUMBER).comments, []);
  assert.deepEqual(result.skippedIssues, SKIPPED);
});

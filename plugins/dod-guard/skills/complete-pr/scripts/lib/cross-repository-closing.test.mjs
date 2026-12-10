// A pull request that also closes an issue in another repository: the merge helper records completion only on
// the closing issues of its own repository, on both delivery routes and on merged recovery, and names the other
// repository's issue in its result as skipped. Issue #1413.
// biome-ignore-all lint/correctness/noNodejsModules: node:test, node:assert and temp files are the test harness
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { HEAD, ISSUE, MERGE, PULL, REPO } from "./closure-legacy.fake-gh.mjs";
import { recordComments } from "./closure-records.mjs";
import { completePullRequest } from "./complete-pr.mjs";
import { createFixtureLocalGit, FixtureClient, immediateOptions, pull } from "./complete-pr.test-support.mjs";
import { createCompletionRecorder } from "./completion-recorder.mjs";
import { fakeGitHub } from "./harness/closure-fake-github.mjs";
import { recoverMergedPullRequest } from "./merged-recovery.mjs";
import { ordinaryFixture } from "./ordinary.test-support.mjs";

const OWN = "TychoHenzen/dod-guard";
const OTHER = "TychoHenzen/other";
const OWN_ISSUE = 12;
// The other repository's issue, and the unrelated issue of the same number in the own repository.
const SHARED_NUMBER = 84;
const SKIPPED = [{ issue: `${OTHER}#${SHARED_NUMBER}`, reason: "the issue belongs to another repository" }];
const directory = mkdtempSync(join(tmpdir(), "cross-repository-closing-"));
let handoffCount = 0;

after(() => {
  rmSync(directory, { force: true, recursive: true });
});

const closed = (repository, number) => ({ number, repository, state: "CLOSED", url: "issue" });

// A client in repository whose pull request merges at HEAD as MERGE and closes issues.
function mergingClient(repository, issues) {
  const ready = () => pull({ headRepository: repository, headSha: HEAD, isDraft: false, number: PULL });
  const merged = { ...ready(), mergeCommitSha: MERGE, state: "MERGED" };
  return new FixtureClient({
    clientRepository: repository,
    issues: [issues],
    pulls: [ready(), ready(), ready(), merged],
    refs: [{ sha: HEAD }, null],
    repository: { nameWithOwner: repository },
  });
}

// The own repository holds #12 and an unrelated #84, so a record written on #84 by number alone would land.
function ownRepository() {
  const issue = (number) => ({ number, comments: [] });
  return fakeGitHub({ items: [], issues: [issue(OWN_ISSUE), issue(SHARED_NUMBER)], pullRequests: [] });
}

// The structured route's record step, built from a handoff file as --handoff-file builds it. The checks it runs
// before the merge are left out: they read the description, which these tests do not hold.
function structuredRecord(runner) {
  handoffCount += 1;
  const path = join(directory, `handoff-${handoffCount}.md`);
  const rows = JSON.stringify([{ id: "AC-01", status: "pass" }]);
  writeFileSync(path, `## Implementation handoff\n\n## Acceptance matrix\n\n\`\`\`json\n${rows}\n\`\`\`\n`, "utf8");
  const request = { children: [], handoffFile: path, ordinary: false, repository: OWN };
  return { record: createCompletionRecorder(request, runner).record };
}

const options = (completion) => ({ ...immediateOptions, completion, localGit: createFixtureLocalGit() });
const records = (github, number) => recordComments(github.state.issues.get(number).comments, "completion");
const commentWrites = (github, number) =>
  github.calls.filter((args) => args.includes("POST") && args.includes(`repos/${OWN}/issues/${number}/comments`));

test("E1: the structured route records #12, writes nothing on its own #84, and names other#84 as skipped", async () => {
  const github = ownRepository();
  const client = mergingClient(OWN, [closed(OWN, OWN_ISSUE), closed(OTHER, SHARED_NUMBER)]);

  const result = await completePullRequest(client, options(structuredRecord(github.runner)));

  assert.deepEqual(result.completion.records, [{ issue: OWN_ISSUE, action: "posted" }]);
  assert.equal(records(github, OWN_ISSUE).length, 1);
  assert.deepEqual(github.state.issues.get(SHARED_NUMBER).comments, []);
  assert.deepEqual(commentWrites(github, SHARED_NUMBER), []);
  assert.deepEqual(result.skippedIssues, SKIPPED);
  assert.equal(result.branch, "deleted");
});

test("E2: the ordinary route records its own issue, finishes without a stop, and names other#84 as skipped", async () => {
  const fixture = ordinaryFixture({ merged: true });
  const completion = createCompletionRecorder({ handoffFile: null, ordinary: true, repository: REPO }, fixture.runner);
  const client = mergingClient(REPO, [closed(REPO, ISSUE), closed(OTHER, SHARED_NUMBER)]);

  const result = await completePullRequest(client, options(completion));

  assert.deepEqual(result.completion, { records: [{ issue: ISSUE, action: "posted" }], ordinary: true });
  assert.deepEqual(fixture.state.writes, [{ method: "POST", endpoint: `repos/${REPO}/issues/${ISSUE}/comments` }]);
  assert.deepEqual(result.skippedIssues, SKIPPED);
  assert.equal(result.branch, "deleted");
});

test("Keeps: a pull request closing several issues of its own repository writes one record on each", async () => {
  const github = ownRepository();
  const client = mergingClient(OWN, [closed(OWN, OWN_ISSUE), closed(OWN, SHARED_NUMBER)]);

  const result = await completePullRequest(client, options(structuredRecord(github.runner)));

  assert.deepEqual(result.completion.records, [
    { issue: OWN_ISSUE, action: "posted" },
    { issue: SHARED_NUMBER, action: "posted" },
  ]);
  assert.deepEqual([records(github, OWN_ISSUE).length, records(github, SHARED_NUMBER).length], [1, 1]);
});

test("merged recovery checks the Project and records only its own repository's closing issue", async () => {
  const github = ownRepository();
  const statusReads = [];
  const client = mergingClient(OWN, [closed(OWN, OWN_ISSUE), closed(OTHER, SHARED_NUMBER)]);
  client.pulls = [
    { ...pull({ headRepository: OWN, headSha: HEAD, isDraft: false }), mergeCommitSha: MERGE, state: "MERGED" },
  ];
  client.projectStatusReader = (number) => {
    statusReads.push(number);
    return ["Done"];
  };

  const result = await recoverMergedPullRequest(client, options(structuredRecord(github.runner)));

  assert.deepEqual(statusReads, [OWN_ISSUE]);
  assert.deepEqual(result.completion.records, [{ issue: OWN_ISSUE, action: "posted" }]);
  assert.deepEqual(github.state.issues.get(SHARED_NUMBER).comments, []);
  assert.deepEqual(result.skippedIssues, SKIPPED);
});

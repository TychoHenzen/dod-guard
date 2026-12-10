// Tests for the completion recorder each delivery route builds: the structured record from a handoff
// matrix, the ordinary record, an unreadable handoff, and no recorder for --no-linked-issue.
// biome-ignore-all lint/correctness/noNodejsModules: node:test, node:assert and temp files are the test harness
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { HEAD, MERGE, REPO } from "./closure-legacy.fake-gh.mjs";
import { recordComments } from "./closure-records.mjs";
import { createCompletionRecorder } from "./completion-recorder.mjs";
import { CLOSING_ISSUE, closingComments } from "./harness/closure-completion-cases.mjs";
import { mergeResult, REPOSITORY } from "./harness/closure-deliveries.mjs";
import { fakeGitHub } from "./harness/closure-fake-github.mjs";
import { recordedSnapshot } from "./harness/closure-snapshots.mjs";
import { ordinaryFixture } from "./ordinary.test-support.mjs";

const CHILD_ISSUE = 777;
const PENDING_ROWS_OPEN = /"pendingRows": \[\n {4}"AC-11"\n {2}\]/;
const NO_MATRIX = /has no ## Acceptance matrix section/;
const MATRIX_ROWS = '[{"id":"AC-01","status":"pass"},{"id":"AC-11","status":"unverified"}]';
const directory = mkdtempSync(join(tmpdir(), "completion-recorder-"));

after(() => {
  rmSync(directory, { force: true, recursive: true });
});

function handoffFile(name, text) {
  const path = join(directory, name);
  writeFileSync(path, text, "utf8");
  return path;
}

function noGitHub() {
  throw new Error("no GitHub call was expected");
}

function route(overrides) {
  return { children: [], handoffFile: null, noLinkedIssue: false, ordinary: false, ...overrides };
}

test("the structured route records the closing issue and each child with the matrix's pending rows", () => {
  const github = fakeGitHub(recordedSnapshot());
  const path = handoffFile("matrix.md", ["## Acceptance matrix", "", "```json", MATRIX_ROWS, "```", ""].join("\n"));
  const request = route({ children: [CHILD_ISSUE], handoffFile: path, repository: REPOSITORY });

  const recorder = createCompletionRecorder(request, github.runner);

  assert.deepEqual(recorder.record(mergeResult([CLOSING_ISSUE])).records, [
    { issue: CLOSING_ISSUE, action: "posted" },
    { issue: CHILD_ISSUE, action: "posted" },
  ]);
  assert.match(recordComments(closingComments(github), "completion")[0].body, PENDING_ROWS_OPEN);
});

test("the ordinary route records each linked closing issue as an ordinary delivery", () => {
  const fixture = ordinaryFixture({ merged: true });
  const recorder = createCompletionRecorder(route({ ordinary: true, repository: REPO }), fixture.runner);
  const merge = {
    linkedIssues: [{ number: 61, state: "CLOSED" }],
    mergeCommitSha: MERGE,
    pullNumber: 62,
    trustedHead: HEAD,
  };

  assert.deepEqual(recorder.record(merge), { records: [{ issue: 61, action: "posted" }], ordinary: true });
});

test("a handoff with no acceptance matrix stops before any GitHub call", () => {
  const path = handoffFile("no-matrix.md", "## Implementation handoff\n\nNo matrix.\n");

  assert.throws(() => createCompletionRecorder(route({ handoffFile: path, repository: REPOSITORY }), noGitHub), {
    code: "handoff_unreadable",
    message: NO_MATRIX,
  });
});

test("a handoff file that does not exist stops as unreadable", () => {
  const request = route({ handoffFile: join(directory, "missing.md"), repository: REPOSITORY });

  assert.throws(() => createCompletionRecorder(request, noGitHub), { code: "handoff_unreadable" });
});

test("the no-linked-issue route builds no recorder", () => {
  assert.equal(createCompletionRecorder(route({ noLinkedIssue: true }), noGitHub), null);
});

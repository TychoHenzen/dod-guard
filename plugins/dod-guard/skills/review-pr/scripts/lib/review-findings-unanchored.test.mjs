import assert from "node:assert/strict";
import test from "node:test";
import { buildReview } from "./review-findings.mjs";
import { RENAMED, unanchoredInputs } from "./review-findings-unanchored.test-support.mjs";
import { findingsFixture } from "./review-pr.test-support.mjs";
import { fileMarker } from "./visible-ids.mjs";

const { HEAD, PBI, FIX } = findingsFixture;
const build = (severity) =>
  buildReview({ headSha: HEAD, scan: { violations: [] }, pbi: PBI, subIssues: [], ...unanchoredInputs(severity) });

// E5: a rename shows no line, so the finding is a comment on the whole file.
test("a MAJOR finding on a rename-only diff is posted as a whole-file comment on the renamed file", () => {
  const { payload, fileComments, recommendation } = build("MAJOR");
  assert.equal(recommendation, "REQUEST_CHANGES");
  assert.deepEqual(payload.comments, []);
  assert.equal(fileComments.length, 1);
  const [comment] = fileComments;
  assert.deepEqual([comment.commit_id, comment.path, comment.subject_type], [HEAD, RENAMED, "file"]);
  assert.equal("line" in comment, false);
  assert.match(comment.body, /^\*\*MAJOR\*\*/);
  assert.ok(comment.body.includes(`Cited location: \`${FIX}:72\``), comment.body);
  assert.ok(comment.body.endsWith(fileMarker(HEAD)), comment.body);
});

test("a BLOCKER finding on a rename-only diff blocks, with its whole-file comment", () => {
  const { fileComments, recommendation } = build("BLOCKER");
  assert.equal(recommendation, "BLOCK");
  assert.deepEqual(
    fileComments.map(({ path }) => path),
    [RENAMED],
  );
});

test("a MINOR finding on a rename-only diff receives a whole-file comment", () => {
  const { payload, fileComments, recommendation } = build("MINOR");
  assert.equal(recommendation, "REQUEST_CHANGES");
  assert.deepEqual(payload.comments, []);
  assert.equal(fileComments.length, 1);
  assert.match(fileComments[0].body, /^\*\*MINOR\*\*/);
});

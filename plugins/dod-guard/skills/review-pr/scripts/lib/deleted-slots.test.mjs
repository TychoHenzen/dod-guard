// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { buildReview } from "./review-findings.mjs";
import { complete, findingsFixture, judgment } from "./review-pr.test-support.mjs";
import { reviewSlots, slotsByLens } from "./review-slots.mjs";
import { parseDiffLines } from "./unified-diff.mjs";

const { HEAD, PBI, question } = findingsFixture;

// The lines Git writes for a deleted one-line file.
const deletion = (path) => [
  `diff --git a/${path} b/${path}`,
  "deleted file mode 100644",
  `--- a/${path}`,
  "+++ /dev/null",
  "@@ -1 +0,0 @@",
  "-old",
];

// Git writes no `---` line and no hunk for a deleted image.
const imageDeletion = (path) => [
  `diff --git a/${path} b/${path}`,
  "deleted file mode 100644",
  `Binary files a/${path} and /dev/null differ`,
];

const planFor = (path) => [
  { slot: `file:${path}`, questions: [question("F1", "review-pr-feature"), question("D1", "review-pr-design")] },
  {
    slot: "criterion:1",
    questions: [question("R1", "review-pr-reliability"), question("H1", "review-pr-hygiene")],
  },
];

// Each finding the reviewer reports stays its own group, J1, J2, and so on, on
// a diff that only deletes `path`.
function buildDeletionOnly({ path, diffLines, reviewer = "review-pr-feature", findings = [] }) {
  const plan = planFor(path);
  const groups = findings.map((_, index) => ({ members: [`J${index + 1}`], representative: `J${index + 1}` }));
  return buildReview({
    headSha: HEAD,
    scan: { violations: [] },
    diff: diffLines.join("\n"),
    pbi: PBI,
    subIssues: [],
    plan,
    results: complete([{ reviewer, findings }], slotsByLens(plan)),
    merge: { groups, scanner: [] },
  });
}

const where = ({ path, line, side }) => ({ path, line, side });
const CITED_OUTSIDE = /Cited location: `src\/app\.js:9`/u;
const IMAGE_REFUSAL =
  /No diff line can hold an inline comment for 1 BLOCKER or MAJOR finding\(s\): assets\/old-logo\.png:1\. Nothing was posted/u;

test("a diff that only deletes generated files and sidecars is refused", () => {
  const diff = ["packages/a/dist/old.js", "Scripts/Foo.cs.uid", "art/icon.png.import"].flatMap(deletion).join("\n");
  const { added: changedLines, deleted: deletedPaths } = parseDiffLines(diff);

  assert.throws(() => reviewSlots({ changedLines, deletedPaths, pbi: PBI, subIssues: [] }), {
    message: "The diff names no changed files (generated files and sidecars are skipped)",
  });
});

test("the build regenerates a deleted file's slot and posts a review of a deletion-only diff", () => {
  const { recommendation, payload } = buildDeletionOnly({ path: "docs/old.md", diffLines: deletion("docs/old.md") });

  assert.equal(recommendation, "APPROVE");
  assert.deepEqual(payload.comments, []);
});

test("a MAJOR finding on a deleted file gets a thread on the file's removed line", () => {
  const { recommendation, payload } = buildDeletionOnly({
    path: "docs/old.md",
    diffLines: deletion("docs/old.md"),
    findings: [judgment("docs/old.md", { line: 1 })],
  });

  assert.equal(recommendation, "REQUEST_CHANGES");
  assert.deepEqual(payload.comments.map(where), [{ path: "docs/old.md", line: 1, side: "LEFT" }]);
});

test("a MAJOR finding on a file the deletion-only diff does not touch sits on the first removed line", () => {
  const { payload } = buildDeletionOnly({
    path: "docs/old.md",
    diffLines: deletion("docs/old.md"),
    reviewer: "review-pr-reliability",
    findings: [judgment("src/app.js", { slot: "criterion:1", line: 9 })],
  });

  assert.deepEqual(payload.comments.map(where), [{ path: "docs/old.md", line: 1, side: "LEFT" }]);
  assert.match(payload.comments[0].body, CITED_OUTSIDE);
});

// A deleted image shows no line, so a thread has nowhere to sit. The build
// refuses any diff with no added or removed line the same way (see
// review-findings-unanchored.test.mjs).
test("a MAJOR finding on a diff that only deletes an image is refused, because no line can hold it", () => {
  assert.throws(
    () =>
      buildDeletionOnly({
        path: "assets/old-logo.png",
        diffLines: imageDeletion("assets/old-logo.png"),
        findings: [judgment("assets/old-logo.png", { line: 1 })],
      }),
    IMAGE_REFUSAL,
  );
});

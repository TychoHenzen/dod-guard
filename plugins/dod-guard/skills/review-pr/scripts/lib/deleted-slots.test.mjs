// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { buildReview } from "./review-findings.mjs";
import { complete, findingsFixture } from "./review-pr.test-support.mjs";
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

test("a diff that only deletes generated files and sidecars is refused", () => {
  const diff = ["packages/a/dist/old.js", "Scripts/Foo.cs.uid", "art/icon.png.import"].flatMap(deletion).join("\n");
  const { added: changedLines, deleted: deletedPaths } = parseDiffLines(diff);

  assert.throws(() => reviewSlots({ changedLines, deletedPaths, pbi: PBI, subIssues: [] }), {
    message: "The diff names no changed files (generated files and sidecars are skipped)",
  });
});

test("the build regenerates a deleted file's slot and posts a review of a deletion-only diff", () => {
  const plan = [
    { slot: "file:docs/old.md", questions: [question("F1", "review-pr-feature"), question("D1", "review-pr-design")] },
    {
      slot: "criterion:1",
      questions: [question("R1", "review-pr-reliability"), question("H1", "review-pr-hygiene")],
    },
  ];
  const inputs = { headSha: HEAD, scan: { violations: [] }, diff: deletion("docs/old.md").join("\n"), plan };
  const results = complete([], slotsByLens(plan));

  const merge = { groups: [], scanner: [] };
  const { recommendation, payload } = buildReview({ ...inputs, pbi: PBI, subIssues: [], results, merge });

  assert.equal(recommendation, "APPROVE");
  assert.deepEqual(payload.comments, []);
});

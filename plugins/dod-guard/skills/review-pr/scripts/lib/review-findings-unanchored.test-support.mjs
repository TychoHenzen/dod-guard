import { slotsByLens } from "./plan-slots.mjs";
import { complete, findingsFixture, judgment } from "./review-pr.test-support.mjs";

const { FIX, question } = findingsFixture;

const RENAMED = "docs/new.md";

// A pure rename: Git shows no added or removed line, so no diff line can hold
// a thread on it.
const NO_LINES_DIFF = [
  `diff --git a/docs/old.md b/${RENAMED}`,
  "similarity index 100%",
  "rename from docs/old.md",
  `rename to ${RENAMED}`,
  "",
].join("\n");

// A finding from the feature reviewer on `${FIX}:72`, a file the diff does not
// touch, with the rename's file slot and the criterion slot asked by all four
// lenses between them. The merge keeps the finding as its own group.
function unanchoredInputs(severity) {
  const plan = [
    { slot: `file:${RENAMED}`, questions: [question("F1", "review-pr-feature"), question("D1", "review-pr-design")] },
    { slot: "criterion:1", questions: [question("R1", "review-pr-reliability"), question("H1", "review-pr-hygiene")] },
  ];
  const finding = judgment(FIX, { slot: `file:${RENAMED}`, severity });
  const results = complete([{ reviewer: "review-pr-feature", findings: [finding] }], slotsByLens(plan));
  const merge = { groups: [{ members: ["J1"], representative: "J1" }], scanner: [] };
  return { plan, results, merge, diff: NO_LINES_DIFF };
}

export { NO_LINES_DIFF, RENAMED, unanchoredInputs };

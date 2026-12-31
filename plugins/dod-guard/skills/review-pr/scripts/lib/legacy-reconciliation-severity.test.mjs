import assert from "node:assert/strict";
import test from "node:test";
import { archived, body, rebuilt, review, root } from "./legacy-reconciliation.test-support.mjs";
import { planLegacyReconciliation } from "./legacy-reconciliation-plan.mjs";
import { reviewCoverage } from "./review-coverage.mjs";

const DEFERRED = [
  "### Deferred findings",
  "",
  "Every BLOCKER gets a thread; the worst MAJOR findings fill the rest up to 5. No reply needed.",
  "- MAJOR `major.js:5` 2 quality-guard findings: `line-length` x2",
  "",
  "### Minor notes",
].join("\n");
const mixedBody = body.replace("1 MAJOR", "2 MAJOR").replace("### Minor notes", DEFERRED);
const major = {
  path: "major.js",
  line: 5,
  sourcePath: "major.js",
  sourceLine: 5,
  severity: "MAJOR",
  headline: "2 quality-guard findings: `line-length` x2",
  body: "**MAJOR** quality-guard structural findings (2)",
  recoveryBody:
    "**MAJOR** quality-guard structural findings (2)\n\n- `line-length` line 5: long\n- `line-length` line 6: long",
};
function mixedPlan(bodyText = mixedBody, candidate = major) {
  const mixed = { ...review, body: bodyText };
  const mixedContract = reviewCoverage([mixed]);
  return planLegacyReconciliation(mixedContract, {
    review: mixed,
    roots: [root],
    oldPayload: { ...archived, body: bodyText },
    allPayload: { ...rebuilt, comments: [...rebuilt.comments, candidate] },
  });
}
test("recover original deferred MAJOR and MINOR notes in their exact sections and severity", () => {
  const mixed = mixedPlan();
  assert.equal(mixed.state, "planned");
  assert.equal(mixed.posts.length, 2);
  assert.match(mixed.posts[0].body, /^\*\*MAJOR\*\*/);
  assert.match(mixed.posts[0].body, /line 6: long/);
  assert.equal(mixedPlan(mixedBody.replace("- MAJOR `major.js", "- `major.js")).state, "blocked");
  assert.equal(mixedPlan(mixedBody.replace("- `a.js", "- MAJOR `a.js")).state, "blocked");
  assert.equal(mixedPlan(mixedBody, { ...major, severity: "MINOR" }).state, "blocked");
  assert.equal(mixedPlan(mixedBody, { ...major, sourceLine: 6 }).state, "blocked");
  assert.equal(mixedPlan(mixedBody, { ...major, headline: "wrong scanner evidence" }).state, "blocked");
  assert.equal(mixedPlan(mixedBody.replace("### Minor notes", "### Deferred findings")).state, "blocked");
  assert.equal(mixedPlan(mixedBody + "\n\n...and 1 more findings, counted above and not listed.").state, "blocked");
  assert.equal(mixedPlan(mixedBody, { ...major, recoveryBody: "**MINOR** wrong severity" }).state, "blocked");
});

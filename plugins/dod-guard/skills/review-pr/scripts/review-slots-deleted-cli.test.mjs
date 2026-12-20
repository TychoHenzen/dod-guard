import assert from "node:assert/strict";
import test from "node:test";
import { CRITERION, fileEntry, slotsStep } from "./harness/slots-cli.mjs";

const deletedEntry = (path) => fileEntry(path, `${path} (deleted)`);

// The lines `git diff --unified=0` writes for a deleted text file.
const deletedText = (path) => [
  `diff --git a/${path} b/${path}`,
  "deleted file mode 100644",
  "index 7898192..0000000",
  `--- a/${path}`,
  "+++ /dev/null",
  "@@ -1,2 +0,0 @@",
  "-# Plan",
  "----",
];

test("a diff that only deletes five documents lists one deleted entry each, then the criterion", () => {
  const plans = [
    "AUDIT",
    "IMPLEMENTATION_PLAN",
    "LESSONS",
    "REMEDIATION_QUESTIONNAIRE",
    "REMEDIATION_QUESTIONNAIRE_V2",
  ].map((name) => `docs/MAP_GENERATION_${name}.md`);

  const { counts, slots } = slotsStep(plans.flatMap(deletedText));

  assert.deepEqual(slots, [...plans.map(deletedEntry), CRITERION]);
  assert.equal(counts.files, plans.length);
});

// Git orders a diff by path, so the deletion comes first and must still be listed second.
test("a deleted file gets its entry after the edited file and before the criteria", () => {
  const edited = [
    "diff --git a/src/app.js b/src/app.js",
    "index 7898192..6178079 100644",
    "--- a/src/app.js",
    "+++ b/src/app.js",
    "@@ -1,0 +2,2 @@",
    "+const one = 1;",
    "+const two = 2;",
  ];

  const { slots } = slotsStep([...deletedText("docs/old-plan.md"), ...edited]);

  assert.deepEqual(slots, [fileEntry("src/app.js"), deletedEntry("docs/old-plan.md"), CRITERION]);
});

test("a diff that only deletes an image lists one deleted entry for it, then the criterion", () => {
  const { slots } = slotsStep([
    "diff --git a/assets/old-logo.png b/assets/old-logo.png",
    "deleted file mode 100644",
    "index 5f3c2a1..0000000",
    "Binary files a/assets/old-logo.png and /dev/null differ",
  ]);

  assert.deepEqual(slots, [deletedEntry("assets/old-logo.png"), CRITERION]);
});

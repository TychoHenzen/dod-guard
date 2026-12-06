// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { readFileSync } from "node:fs";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { join } from "node:path";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { run, withDir, write } from "./lib/review-findings-cli.test-support.mjs";
import { pbiJson } from "./lib/review-pr.test-support.mjs";

const ONE_CRITERION = pbiJson({ body: "## Acceptance criteria\n\n- [ ] AC-1 the plans are gone\n" });
const CRITERION = { slot: "criterion:1", kind: "criterion", text: "AC-1 the plans are gone" };

const fileEntry = (path, text = path) => ({ slot: `file:${path}`, kind: "file", text });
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

function slotsStep(diffLines) {
  return withDir((dir) => {
    const out = join(dir, "slots.json");
    const result = run([
      "slots",
      `--diff=${write(dir, "unified0.diff", `${diffLines.join("\n")}\n`)}`,
      `--pbi=${write(dir, "pbi.json", ONE_CRITERION)}`,
      `--sub-issues=${write(dir, "sub-issues.json", [[]])}`,
      `--out=${out}`,
    ]);
    if (result.status !== 0) {
      throw new Error(`The slots step failed: ${result.stderr}`);
    }
    return { counts: JSON.parse(result.stdout), slots: JSON.parse(readFileSync(out, "utf8")) };
  });
}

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

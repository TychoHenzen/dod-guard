import assert from "node:assert/strict";
import test from "node:test";
import { CRITERION, fileEntry, slotsStep } from "./harness/slots-cli.mjs";

// The lines `git diff --unified=0` writes for a rename with no content change.
const renameOnly = [
  "diff --git a/docs/old.md b/docs/new.md",
  "similarity index 100%",
  "rename from docs/old.md",
  "rename to docs/new.md",
];

// A file that only loses a line shows a removed line and no added one.
const trimOnly = [
  "diff --git a/src/a.js b/src/a.js",
  "index 7898192..6178079 100644",
  "--- a/src/a.js",
  "+++ b/src/a.js",
  "@@ -3 +2,0 @@",
  "-old",
];

test("a diff that only renames a file lists the new path with the old one, then the criterion", () => {
  const { counts, slots } = slotsStep(renameOnly);

  assert.deepEqual(slots, [fileEntry("docs/new.md", "docs/new.md (renamed from docs/old.md)"), CRITERION]);
  assert.equal(counts.files, 1);
});

test("a diff that only removes a line lists the file, then the criterion", () => {
  const { counts, slots } = slotsStep(trimOnly);

  assert.deepEqual(slots, [fileEntry("src/a.js", "src/a.js (only removes lines)"), CRITERION]);
  assert.equal(counts.files, 1);
});

test("a rename and a trim in one diff list both files before the criterion", () => {
  const { slots } = slotsStep([...renameOnly, ...trimOnly]);

  assert.deepEqual(
    slots.map(({ slot }) => slot),
    ["file:docs/new.md", "file:src/a.js", "criterion:1"],
  );
});

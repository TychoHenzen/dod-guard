import assert from "node:assert/strict";
import { test } from "node:test";
import { scopeOwners } from "./open-issue-owners.mjs";

const OWNER = 7; // the number of the one open issue each test lists
const REFINED = 1473; // the issue being refined, which is never its own owner
const HANDOFF = "skills/next-ticket/scripts/handoff-evidence-problems.mjs";
const HANDOFF_FILE = `plugins/dod-guard/${HANDOFF}`;
const FOSSIL_INDEX = "packages/fossil/src/index.ts";
const BAKE = "WaitForBakeSync";
const INDEX_FILES = [
  "packages/fossil/src/index.ts",
  "packages/code-explorer/src/index.ts",
  "packages/knowledge-base/src/index.ts",
];

const issue = (title, body) => ({ number: OWNER, title, body, html_url: `https://github.com/o/r/issues/${OWNER}` });
const owners = (entry, terms, files) =>
  scopeOwners({ issues: [entry], terms, issue: REFINED, files }).map(({ number }) => number);

test("E1: an issue that cites only a file name no other file has is an owner", () => {
  const entry = issue("Split the problems file", "Split handoff-evidence-problems.mjs:95-98 in two.");
  const files = [HANDOFF_FILE, ...INDEX_FILES];
  assert.deepEqual(scopeOwners({ issues: [entry], terms: [HANDOFF], issue: REFINED, files }), [
    {
      number: OWNER,
      title: "Split the problems file",
      url: `https://github.com/o/r/issues/${OWNER}`,
      terms: [HANDOFF],
    },
  ]);
});

test("E1: a planned file that does not exist yet is found by its file name while no file has that name", () => {
  const entry = issue("New helper", "Add `brand-new-helper.mjs` beside the others.");
  assert.deepEqual(owners(entry, ["plugins/dod-guard/lib/brand-new-helper.mjs"], INDEX_FILES), [OWNER]);
});

test("Keeps: an issue that says only a common file name is not an owner of an unrelated path", () => {
  const entry = issue("Fix index", "The bug is in index.ts, and also in src/other.ts.");
  assert.deepEqual(owners(entry, [FOSSIL_INDEX], INDEX_FILES), []);
});

test("Keeps: a common file name still matches with its last folder in front", () => {
  const entry = issue("Fix fossil", "The bug is in src/index.ts.");
  assert.deepEqual(owners(entry, [FOSSIL_INDEX], INDEX_FILES), [OWNER]);
});

test("Keeps: a planned path with backslashes finds an issue that cites the file name alone", () => {
  const entry = issue("Split", "Split handoff-evidence-problems.mjs");
  assert.deepEqual(owners(entry, [HANDOFF.replaceAll("/", "\\")], [HANDOFF_FILE]), [OWNER]);
});

test("Keeps: an issue's backslash path still matches by its last two parts", () => {
  const entry = issue("Split", "Split lib\\handoff-evidence-problems.mjs");
  assert.deepEqual(owners(entry, ["x/lib/handoff-evidence-problems.mjs"], [HANDOFF_FILE]), [OWNER]);
});

test("Keeps: a symbol term matches in the title or body, with or without a file listing", () => {
  const entry = issue("WaitForBakeSync hangs", "Nothing else.");
  assert.deepEqual(owners(entry, [BAKE], [HANDOFF_FILE]), [OWNER]);
  assert.deepEqual(owners(entry, [BAKE], undefined), [OWNER]);
});

test("without a file listing no file name is searched alone", () => {
  const entry = issue("Split", "Split handoff-evidence-problems.mjs");
  assert.deepEqual(owners(entry, [HANDOFF], undefined), []);
});

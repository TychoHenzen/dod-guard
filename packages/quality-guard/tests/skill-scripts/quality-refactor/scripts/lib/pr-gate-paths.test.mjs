import assert from "node:assert/strict";
import test from "node:test";

import {
  GENERATED_PATHS,
  isGenerated,
  normalizePath,
  parseNameStatus,
} from "../../../../../skills/quality-refactor/scripts/lib/pr-gate-paths.mjs";

test("normalizePath makes Windows and dot-relative paths comparable", () => {
  assert.equal(
    normalizePath("packages\\quality-guard\\a.mjs"),
    "packages/quality-guard/a.mjs",
  );
  assert.equal(normalizePath("./packages/a.mjs"), "packages/a.mjs");
});

test("generated output is recognised by path fragment", () => {
  assert.equal(isGenerated("packages/code-explorer/dist-test/src/a.js"), true);
  assert.equal(isGenerated("packages/code-explorer/dist/src/a.js"), true);
  assert.equal(isGenerated("node_modules/x/index.js"), true);
  assert.equal(isGenerated("packages/code-explorer/src/a.ts"), false);
  assert.ok(GENERATED_PATHS.includes("/dist-test/"));
});

test("parseNameStatus maps each file to its merge-base path", () => {
  const rows = [
    "M\tsrc\\a.cs",
    "A\tsrc/b.cs",
    "R087\tsrc/old.cs\tsrc/new.cs",
    "C100\tsrc/orig.cs\tsrc/copy.cs",
    "",
  ];
  assert.deepEqual(parseNameStatus(rows.join("\n")), [
    { path: "src/a.cs", basePath: "src/a.cs" },
    { path: "src/b.cs", basePath: null },
    { path: "src/new.cs", basePath: "src/old.cs" },
    { path: "src/copy.cs", basePath: "src/orig.cs" },
  ]);
});

test("a deleted file maps to itself so its findings count as removed", () => {
  assert.deepEqual(parseNameStatus("D\tsrc/gone.cs\n"), [
    { path: "src/gone.cs", basePath: "src/gone.cs" },
  ]);
});

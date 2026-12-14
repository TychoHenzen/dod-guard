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

test("parseNameStatus reads the quoted names git writes by default", () => {
  const rows = [
    'M\t"src/caf\\303\\251 menu.mjs"',
    'A\t"src/a\\"b.mjs"',
    'R100\tsrc/old name.mjs\t"src/n\\303\\251 name.mjs"',
    'C090\t"src/\\303\\251.mjs"\t"src/\\303\\251 copy.mjs"',
    'D\t"src/gon\\303\\251.mjs"',
  ];
  assert.deepEqual(parseNameStatus(rows.join("\n")), [
    { path: "src/caf\u00e9 menu.mjs", basePath: "src/caf\u00e9 menu.mjs" },
    { path: 'src/a"b.mjs', basePath: null },
    { path: "src/n\u00e9 name.mjs", basePath: "src/old name.mjs" },
    { path: "src/\u00e9 copy.mjs", basePath: "src/\u00e9.mjs" },
    { path: "src/gon\u00e9.mjs", basePath: "src/gon\u00e9.mjs" },
  ]);
});

test("a deleted file maps to itself so its findings count as removed", () => {
  assert.deepEqual(parseNameStatus("D\tsrc/gone.cs\n"), [
    { path: "src/gone.cs", basePath: "src/gone.cs" },
  ]);
});

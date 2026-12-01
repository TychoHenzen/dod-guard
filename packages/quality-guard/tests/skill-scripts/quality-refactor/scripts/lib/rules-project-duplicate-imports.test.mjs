import assert from "node:assert/strict";
import { test } from "node:test";
import { buildConfig } from "#quality-guard-config";
import { checkDuplication } from "#quality-guard-rules-project";

const wrappedImport = [
  "import {",
  "  alpha,",
  "  beta,",
  "  gamma,",
  "  delta,",
  "  epsilon,",
  '} from "./shared.mjs";',
];

const exportList = [
  "export {",
  "  north,",
  "  south,",
  "  east,",
  "  west,",
  "  zenith,",
  "};",
];

const code = [
  "const first = 1;",
  "const second = 2;",
  "const third = 3;",
  "const fourth = 4;",
  "const fifth = 5;",
  "const sixth = 6;",
];

function findDuplicates(first, second) {
  const files = [
    { rel: "src/c.ts", lines: first },
    { rel: "src/d.ts", lines: second },
  ];
  return checkDuplication(files, buildConfig());
}

test("a shared wrapped import is ignored", () => {
  const found = findDuplicates(
    [...wrappedImport, "const one = 1;"],
    [...wrappedImport, "const two = 2;"],
  );
  assert.deepEqual(found, []);
});

test("shared code after a wrapped import is still reported", () => {
  const found = findDuplicates(
    [...wrappedImport, ...code],
    [...wrappedImport, ...code],
  );
  assert.deepEqual(
    found.map((violation) => violation.line),
    [8, 8],
  );
});

test("a shared export list with no module is still reported", () => {
  const found = findDuplicates(
    [...exportList, "const one = 1;"],
    [...exportList, "const two = 2;"],
  );
  assert.deepEqual(
    found.map((violation) => violation.line),
    [1, 1],
  );
});

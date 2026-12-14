import assert from "node:assert/strict";
import { test } from "node:test";
import { buildConfig } from "#quality-guard-config";
import { checkDuplication } from "#quality-guard-rules-project";

const block = [
  "let north = 10;",
  "let south = 20;",
  "let east = 30;",
  "let west = 40;",
  "let up = 50;",
  "let down = 60;",
];

// "src/B.ts" sorts before "src/a.ts" by code unit and after it when case is
// ignored, which is how a case-insensitive file system lists them.
const upper = { rel: "src/B.ts", lines: [...block] };
const lower = {
  rel: "src/a.ts",
  lines: [
    "const first = 0;",
    ...block,
    "const pad = 7;",
    "const more = 8;",
    ...block,
  ],
};

// The site list of each distinct message, so one entry means the findings
// of the block share one message.
function siteLists(files) {
  const found = checkDuplication(files, buildConfig());
  const lists = found.map(
    (violation) => violation.message.split("duplicated at ")[1],
  );
  return [...new Set(lists)];
}

test("sites list by path in code-unit order, then by line number", () => {
  assert.deepEqual(siteLists([lower, upper]), [
    "src/B.ts:1, src/a.ts:2, src/a.ts:10",
  ]);
});

test("the message does not depend on the order the files were read", () => {
  assert.deepEqual(siteLists([upper, lower]), siteLists([lower, upper]));
});

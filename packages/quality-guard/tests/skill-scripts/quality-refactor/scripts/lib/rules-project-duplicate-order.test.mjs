import assert from "node:assert/strict";
import { test } from "node:test";
import { buildConfig } from "#quality-guard-config";
import { checkDuplication } from "#quality-guard-rules-project";

const block = [
  "const a = 1;",
  "const b = 2;",
  "const c = 3;",
  "const d = 4;",
  "const e = 5;",
  "const f = 6;",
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

function sites(files) {
  const found = checkDuplication(files, buildConfig());
  const messages = new Set(found.map((violation) => violation.message));
  assert.equal(messages.size, 1);
  return [...messages][0].split("duplicated at ")[1];
}

test("sites list by path in code-unit order, then by line number", () => {
  assert.equal(sites([lower, upper]), "src/B.ts:1, src/a.ts:2, src/a.ts:10");
});

test("the message does not depend on the order the files were read", () => {
  assert.equal(sites([upper, lower]), sites([lower, upper]));
});

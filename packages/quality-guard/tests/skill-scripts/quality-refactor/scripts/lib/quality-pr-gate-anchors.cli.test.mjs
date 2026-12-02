// The lines and block lengths the scanner reports, as the gate pairs them.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { pullRequest, runGate } from "./quality-pr-gate-cli-test-support.mjs";

const QUOTA_OFF = ["--fix-medium-high=0", "--fix-low=0"];
const LISTS_NOTHING_NEW = /that block|removed by this pull request/;
const NEW_SECOND = /that block \(1\)[^#]*second is exported/;
const NEW_FILE = /that block \(1\)[^#]*src\/new\.js:1/;

const gateOn = (t, base, head) => {
  const result = runGate(pullRequest(t, { base, head }), ...QUOTA_OFF);
  return { ...result, text: readFileSync(result.report, "utf8") };
};

const exportList = (name) =>
  `const first = 1;\nconst second = 2;\nexport {\n  ${name},\n};\n`;

test("a swapped name in an export list blocks as a new dead export", (t) => {
  const base = { "src/a.ts": exportList("first") };
  const result = gateOn(t, base, { "src/a.ts": exportList("second") });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.text, NEW_SECOND);
});

test("an import added above a dead export list lists nothing new", (t) => {
  const base = { "src/a.ts": exportList("first") };
  const head = { "src/a.ts": `import "./b.js";\n${exportList("first")}` };
  const result = gateOn(t, base, head);
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.text, LISTS_NOTHING_NEW);
});

const doc = (word) =>
  `/**\n${[1, 2, 3, 4, 5].map((n) => ` * ${word} ${n}\n`).join("")} */\n`;

test("a deleted doc comment does not hide another in a new file", (t) => {
  const base = { "src/old.js": `${doc("alpha")}const a = 1;\n` };
  const head = {
    "src/old.js": "const a = 1;\n",
    "src/new.js": `${doc("beta")}const b = 2;\n`,
  };
  const result = gateOn(t, base, head);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.text, NEW_FILE);
});

test("cutting the first line of a bloated comment lists nothing new", (t) => {
  const note = [1, 2, 3, 4, 5, 6].map((n) => `// note ${n}\n`);
  const around = (kept) => ({ "src/a.js": `x();\n${kept.join("")}y();\n` });
  const result = gateOn(t, around(note), around(note.slice(1)));
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.text, LISTS_NOTHING_NEW);
});

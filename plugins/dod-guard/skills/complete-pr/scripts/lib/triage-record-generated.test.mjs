import assert from "node:assert/strict";
import test from "node:test";
import { TRIAGE_LIMITS } from "../../../../lib/triage-limits.mjs";
import { buildTriageRecord } from "./triage-record.mjs";

const SHA_LENGTH = 40;
const BASE = "b".repeat(SHA_LENGTH);
const HEAD = "c".repeat(SHA_LENGTH);
// More generated paths than the record holds judged ones.
const GENERATED = Array.from({ length: TRIAGE_LIMITS.conflicts + 1 }, (_, at) => `dist/out-${at}.js`);

const judgedPaths = (count) => Array.from({ length: count }, (_, at) => `src/value-${at}.txt`);

function recordOf(paths) {
  return buildTriageRecord({
    bases: [{ id: "B1", text: "AGENTS.md declares the generator" }],
    conflicts: [
      ...paths.map((path) => ({ class: "source", code: "UU", path })),
      ...GENERATED.map((path) => ({ class: "generated", code: "UU", path })),
    ],
    decisions: [
      ...paths.map((path) => ({ basis: "B1", decision: "combine", path, questionIds: [] })),
      ...GENERATED.map((path) => ({ basis: "B1", decision: "regenerate", path, questionIds: [] })),
    ],
    recordedBase: BASE,
    trustedHead: HEAD,
  });
}

test("gives the generated paths one line after the judged paths", () => {
  const lines = recordOf(judgedPaths(1)).text.split("\n");
  const from = lines.indexOf("Conflicts:");
  assert.deepEqual(lines.slice(from + 1, lines.indexOf("", from)), [
    "- `src/value-0.txt` (source): combine, basis B1, questions none",
    `- ${GENERATED.length} generated path(s): regenerate`,
  ]);
});

test("says the generated paths are not decided in a record written before their decisions", () => {
  const stopped = buildTriageRecord({
    conflicts: GENERATED.map((path) => ({ class: "generated", code: "UU", path })),
    recordedBase: BASE,
    trustedHead: HEAD,
  });
  assert.ok(stopped.text.includes(`- ${GENERATED.length} generated path(s): not decided\n`));
});

test("counts only the judged paths against the record's limit", () => {
  const over = TRIAGE_LIMITS.conflicts + 1;
  assert.equal(recordOf(judgedPaths(TRIAGE_LIMITS.conflicts)).problems, undefined);
  assert.deepEqual(recordOf(judgedPaths(over)).problems, [
    `the record has ${over} judged conflicted paths, over the ${TRIAGE_LIMITS.conflicts} it holds; ` +
      "keep only what the decisions rest on",
  ]);
});

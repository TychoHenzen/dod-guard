import assert from "node:assert/strict";
import test from "node:test";
import { DIFF_CHECK } from "./carry-forward-record.mjs";
import { readHandoffMatrix } from "./handoff-matrix.mjs";
import { compact, compactRow, fullRow, HEAD, handoff } from "./harness/handoff-matrix.test-support.mjs";

test("reads an older handoff's JSON array of full rows as it is", () => {
  const text = handoff(JSON.stringify([fullRow]));
  assert.deepEqual(readHandoffMatrix(text), { rows: [fullRow], headSha: HEAD, compact: false });
  assert.deepEqual(readHandoffMatrix(handoff("[]")), { rows: [], headSha: undefined, compact: false });
});

test("reads the compact shape and stamps the matrix head on every row", () => {
  const carried = { ...compactRow, id: "R2", carryForward: { fromHead: "def5678", paths: ["a.md"] } };
  const read = readHandoffMatrix(compact([compactRow, carried]));
  assert.equal(read.compact, true);
  assert.equal(read.headSha, HEAD);
  assert.deepEqual(read.rows, [
    { ...compactRow, headSha: HEAD },
    {
      ...compactRow,
      id: "R2",
      headSha: HEAD,
      carryForward: { baseHead: "def5678", newHead: HEAD, paths: ["a.md"], diffCheck: DIFF_CHECK },
    },
  ]);
});

test("refuses a compact row that copies a field the issue body or the head owns", () => {
  for (const field of ["path", "proof", "expected", "evidence", "headSha"]) {
    const read = readHandoffMatrix(compact([{ ...compactRow, [field]: "x" }]));
    assert.equal(read.error, `acceptance matrix row R1 holds ${field}, which the issue body or the matrix head owns`);
  }
  const carry = readHandoffMatrix(compact([{ ...compactRow, carryForward: { fromHead: "d", newHead: "e" } }]));
  assert.equal(carry.error, "acceptance matrix row R1 carryForward holds newHead, which is not fromHead or paths");
});

test("names every problem with the compact shape itself", () => {
  const cases = [
    ['{"rows":[]}', "acceptance matrix needs a headSha"],
    ['{"headSha":"abc1234","rows":{}}', "acceptance matrix rows is not a JSON array"],
    ['{"headSha":"abc1234","rows":[],"extra":1}', "acceptance matrix holds extra, which is not headSha or rows"],
    ['{"headSha":"abc1234","rows":[{"status":"pass"}]}', "acceptance matrix row 1 needs an id"],
    ['{"headSha":"abc1234","rows":["R1"]}', "acceptance matrix row 1 is not an object"],
    ['"R1"', "acceptance matrix is not a JSON object of headSha and rows"],
  ];
  for (const [value, error] of cases) {
    assert.equal(readHandoffMatrix(handoff(value)).error, error, value);
  }
});

test("reports a missing section", () => {
  const result = readHandoffMatrix("## Implementation handoff\n\nNo matrix here.\n");

  assert.equal(result.error, "handoff has no ## Acceptance matrix section");
});

test("refuses two matrix headings and ignores one inside a fenced example", () => {
  const block = ["## Acceptance matrix", "", "```json", JSON.stringify([fullRow]), "```", ""].join("\n");
  const twice = readHandoffMatrix(`${block}\n## Notes\n\n${block}`);
  const example = readHandoffMatrix(`## Notes\n\n\`\`\`md\n## Acceptance matrix\n\`\`\`\n\n${block}`);

  assert.equal(twice.error, "handoff has more than one ## Acceptance matrix section");
  assert.deepEqual(example.rows, [fullRow]);
});

test("reports a table-only matrix", () => {
  const text = ["## Acceptance matrix", "", "| id | status |", "| --- | --- |", "| R1 | pass |", ""].join("\n");
  const result = readHandoffMatrix(text);

  assert.equal(result.error, "acceptance matrix has no JSON block");
});

test("reports invalid JSON in the matrix block", () => {
  const result = readHandoffMatrix('## Acceptance matrix\n\n```json\n[{"id": "R1",,}]\n```\n');

  assert.equal(result.error, "acceptance matrix is not valid JSON");
});

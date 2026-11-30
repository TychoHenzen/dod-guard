import assert from "node:assert/strict";
import test from "node:test";
import { body904, replaceOnce } from "./harness/issue-body-fixtures.mjs";
import { postPushInput } from "./post-push-input.mjs";

const MATRIX = '## Acceptance matrix\n\n```json\n{"headSha": "H", "rows": []}\n```\n';

test("builds the input and leaves lens entries as stored", () => {
  const body = replaceOnce(
    body904,
    '{"id": "implementation", "owner": "T1",',
    '{"id": "implementation", "headSha": "old", "owner": "T1",',
  );
  const r = postPushInput({ body, handoff: MATRIX, headSha: "H", children: ["c"] });

  assert.equal(r.failure, undefined);
  assert.equal(r.input.headSha, "H");
  assert.equal(r.input.plannedAcceptanceMatrix, null);
  assert.deepEqual(r.input.acceptanceMatrix, []);
  assert.deepEqual(r.input.children, ["c"]);
  assert.equal(r.input.reviewLenses[0].headSha, "old");
  assert.equal(r.input.reviewLenses[1].headSha, undefined);
  assert.deepEqual(
    r.joinRemainder,
    r.parsed.input.plannedAcceptanceMatrix.map((row) => `planned row ${row.id} has no acceptance matrix row`),
  );
});

test("stops on a body with no Implementation notes", () => {
  const r = postPushInput({ body: "## Outcome\n", handoff: MATRIX, headSha: "H", children: [] });

  assert.equal(r.failure.outcome, "parse error");
  assert.ok(r.failure.remainder.includes("body has no ## Implementation notes section"));
});

test("stops on a handoff with no matrix", () => {
  const r = postPushInput({ body: body904, handoff: "## Implementation handoff\n", headSha: "H", children: [] });

  assert.deepEqual(r, {
    failure: { outcome: "parse error", remainder: ["handoff has no ## Acceptance matrix section"] },
  });
});

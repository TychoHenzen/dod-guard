// Tests for the ordinary path's checklist comparison: a line nested under a criterion is refused by name,
// and every other fault in the checklist is still reported as before.
import assert from "node:assert/strict";
import { test } from "node:test";
import { issueBody, pullBody } from "./ordinary.test-support.mjs";
import { acceptanceGaps } from "./ordinary-criteria.mjs";

const WRECK = "E10: a towed wreck released in the capture zone is held by the jaws' beams and can be cut";
const EVIDENCE = "Evidence: render frames 02 and 04 to 07";
const OTHER = "The record posts once.";

function gaps({ issue, pull }) {
  return acceptanceGaps({
    issueNumber: 61,
    issue: { body: issueBody(issue) },
    pull: { body: pullBody({ items: pull }) },
  });
}

test("a checked criterion with a nested Evidence bullet is refused with one reason that names the line", () => {
  const reasons = gaps({
    issue: [[false, WRECK]],
    pull: [[true, `${WRECK}\n  - ${EVIDENCE}`]],
  });
  assert.deepEqual(reasons, [
    `acceptance criterion "${WRECK}" has a nested line "${EVIDENCE}" under it in the pull request body, ` +
      "which makes its text differ from the issue's; move that line out of the checklist",
  ]);
  assert.ok(!reasons[0].includes("missing"), reasons[0]);
});

test("a nested line without a bullet is named too, and every nested line is named", () => {
  const reasons = gaps({
    issue: [[false, WRECK]],
    pull: [[true, `${WRECK}\n  ${EVIDENCE}\n  * except on Windows\n    1. second note`]],
  });
  assert.deepEqual(reasons, [
    `acceptance criterion "${WRECK}" has nested lines "${EVIDENCE}", "except on Windows", "second note" ` +
      "under it in the pull request body, which make its text differ from the issue's; " +
      "move those lines out of the checklist",
  ]);
});

test("a criterion that is both unchecked and nested reports both faults, and the item is no extra", () => {
  const reasons = gaps({
    issue: [[false, WRECK]],
    pull: [[false, `${WRECK}\n  - ${EVIDENCE}`]],
  });
  assert.equal(reasons.length, 2, reasons.join("\n"));
  assert.equal(reasons[0], `acceptance criterion unchecked in the pull request body: ${WRECK}`);
  assert.ok(reasons[1].includes(`has a nested line "${EVIDENCE}" under it`), reasons[1]);
});

test("a wrapped criterion in the issue still matches, and only the extra line is named", () => {
  const reasons = gaps({
    issue: [[false, "The proof passes\n  an ordinary pull request."]],
    pull: [[true, "The proof passes an ordinary pull\n  request.\n  - Evidence: test 3"]],
  });
  assert.equal(reasons.length, 1, reasons.join("\n"));
  assert.ok(reasons[0].includes('has a nested line "Evidence: test 3" under it'), reasons[0]);
});

test("a nested line the issue has too is not counted, so a body that copies it passes", () => {
  const issue = [[false, `${WRECK}\n  - Seen from the jaws`]];
  assert.deepEqual(gaps({ issue, pull: [[true, `${WRECK}\n  - Seen from the jaws`]] }), []);
  const reasons = gaps({ issue, pull: [[true, `${WRECK}\n  - Seen from the jaws\n  - ${EVIDENCE}`]] });
  assert.equal(reasons.length, 1, reasons.join("\n"));
  assert.ok(reasons[0].includes(`has a nested line "${EVIDENCE}" under it`), reasons[0]);
});

test("a criterion that is absent is still reported as missing, with or without a nested line elsewhere", () => {
  const issue = [
    [false, WRECK],
    [false, OTHER],
  ];
  assert.deepEqual(gaps({ issue, pull: [[true, WRECK]] }), [
    `acceptance criterion missing from the pull request body: ${OTHER}`,
  ]);
  const reasons = gaps({ issue, pull: [[true, `${WRECK}\n  - ${EVIDENCE}`]] });
  assert.equal(reasons.length, 2, reasons.join("\n"));
  assert.ok(reasons[0].includes("has a nested line"), reasons[0]);
  assert.equal(reasons[1], `acceptance criterion missing from the pull request body: ${OTHER}`);
});

test("a criterion the pull request rewords on its own line is still reported as missing", () => {
  const reasons = gaps({ issue: [[false, WRECK]], pull: [[true, `${WRECK}, except on Windows`]] });
  assert.deepEqual(reasons, [`acceptance criterion missing from the pull request body: ${WRECK}`]);
});

test("an unchecked criterion and an extra unchecked item are still reported", () => {
  const reasons = gaps({
    issue: [[false, WRECK]],
    pull: [
      [false, WRECK],
      [false, "Docs updated."],
    ],
  });
  assert.deepEqual(reasons, [
    `acceptance criterion unchecked in the pull request body: ${WRECK}`,
    "unchecked item in the pull request body: Docs updated.",
  ]);
});

test("an extra unchecked item with a nested line is still refused", () => {
  const reasons = gaps({
    issue: [[false, WRECK]],
    pull: [
      [true, WRECK],
      [false, "Docs updated.\n  - see the readme"],
    ],
  });
  assert.deepEqual(reasons, ["unchecked item in the pull request body: Docs updated. - see the readme"]);
});

test("a checked nested checkbox under a checked criterion is refused by name, not passed", () => {
  const reasons = gaps({
    issue: [[false, WRECK]],
    pull: [[true, `${WRECK}\n  - [x] ${EVIDENCE}`]],
  });
  assert.deepEqual(reasons, [
    `acceptance criterion "${WRECK}" has a nested line "${EVIDENCE}" under it in the pull request body, ` +
      "which makes its text differ from the issue's; move that line out of the checklist",
  ]);
});

test("an unchecked nested checkbox is named under its criterion and is no extra item", () => {
  const reasons = gaps({
    issue: [[false, WRECK]],
    pull: [[true, `${WRECK}\n  - [ ] ${EVIDENCE}`]],
  });
  assert.equal(reasons.length, 1, reasons.join("\n"));
  assert.ok(reasons[0].includes(`has a nested line "${EVIDENCE}" under it`), reasons[0]);
});

test("a nested checkbox the issue lists as a criterion of its own is not a stray nested line", () => {
  const body = `${WRECK}\n  - [x] ${OTHER}`;
  assert.deepEqual(gaps({ issue: [[false, `${WRECK}\n  - [ ] ${OTHER}`]], pull: [[true, body]] }), []);
  const issue = [
    [false, WRECK],
    [false, OTHER],
  ];
  assert.deepEqual(gaps({ issue, pull: [[true, body]] }), []);
});

// The #904 body as refinement left it after the implementation handoff was pushed: it adds criterion AC-6 with its
// planned row R11, owned by task T4, so a handoff built from the original body has no row for it.
import { BODY_TEXT } from "./handoff-proof-harness.mjs";

const NEW_ROW = JSON.stringify({
  id: "R11",
  contract: "AC-6",
  path: "exit-code",
  proof: "proof-ac6-exit",
  evidence: "ev-ac6-exit",
  expected: "node scripts/ci/validate-plugins.mjs exits 0 on the branch",
  status: "pending",
});
const NEW_CRITERION = "- [ ] AC-6 (R-4) `node scripts/ci/validate-plugins.mjs` exits 0 on the branch.";
const NEW_VERIFICATION = "- AC-6: run `node scripts/ci/validate-plugins.mjs` and read its exit code.";

function swap(text, from, to) {
  if (!text.includes(from)) {
    throw new Error(`the #904 body no longer holds ${from}`);
  }
  return text.replace(from, to);
}

// The planned row goes after R10, the last row of the planned-acceptance-matrix block.
function withRow(text) {
  const rowStart = text.indexOf('{"id": "R10"');
  const blockEnd = text.indexOf("\n]", rowStart);
  if (rowStart === -1 || blockEnd === -1) {
    throw new Error("the #904 body no longer holds planned row R10");
  }
  return `${text.slice(0, blockEnd)},\n  ${NEW_ROW}${text.slice(blockEnd)}`;
}

function bodyWithPlannedRow() {
  let body = withRow(BODY_TEXT);
  body = swap(body, '"ev-ac5-gates"]', '"ev-ac5-gates", "ev-ac6-exit"]');
  body = swap(body, '"proof-ac5-gates"]', '"proof-ac5-gates", "proof-ac6-exit"]');
  body = swap(
    body,
    '{"id": "AC-5", "evidence": "ac-5-observed"}',
    '$&,\n  {"id": "AC-6", "evidence": "ac-6-observed"}',
  );
  body = swap(body, "\n\n## Verification", `\n${NEW_CRITERION}\n\n## Verification`);
  return `${body.trimEnd()}\n${NEW_VERIFICATION}\n`;
}

export { bodyWithPlannedRow };

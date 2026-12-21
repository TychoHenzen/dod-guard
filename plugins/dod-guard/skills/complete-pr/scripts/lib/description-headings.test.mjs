// A heading that markdownSection, and so the merge proof, takes is that section to the description
// writers too: they edit it in place, so checkboxes never go into a second section of the same name.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bindConvergence, staleHeads } from "./description-convergence.mjs";
import { markCriteria } from "./description-criteria.mjs";
import { DRAFT_HEAD, ISSUE_NUMBER, MERGED_HEAD } from "./harness/described-pull.mjs";

const NBSP_CODE_POINT = 0xa0;
// A trailing blank that is neither a space nor a tab, and that GitHub does not show.
const NBSP = String.fromCodePoint(NBSP_CODE_POINT);

test("a criteria heading ending in a non-breaking space is ticked in place", () => {
  const body = `Closes #${ISSUE_NUMBER}\n\n## Acceptance criteria${NBSP}\n- [ ] E1: first\n`;
  const facts = {
    criteria: [{ label: "E1", text: "E1: first" }],
    rows: [{ id: "E1", status: "pass", headSha: MERGED_HEAD }],
    headSha: MERGED_HEAD,
  };

  assert.equal(markCriteria(body, facts), body.replace("- [ ]", "- [x]"));
});

test("a convergence heading ending in a non-breaking space is rebound in place", () => {
  const body = `## Convergence${NBSP}\n- Handoff: the handoff comment (head ${DRAFT_HEAD})\n`;
  const added = [
    `- Preflight checkpoint: same handoff record (head ${MERGED_HEAD})`,
    "- Remainder: none",
  ].join("\n");
  assert.deepEqual(staleHeads(body, MERGED_HEAD), [DRAFT_HEAD]);
  const bound = bindConvergence(body, { headSha: MERGED_HEAD, issueNumber: ISSUE_NUMBER });
  assert.equal(bound, `${body.replace(DRAFT_HEAD, MERGED_HEAD)}${added}\n`);
});

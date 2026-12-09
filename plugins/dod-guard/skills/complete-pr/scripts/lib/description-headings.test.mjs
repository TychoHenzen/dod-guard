// A heading that markdownSection, and so the merge proof, does not take is no section to the description
// writers either: they add a real one, and never find checkboxes in a section the criteria reader cannot see.
// biome-ignore-all lint/correctness/noNodejsModules: node:test and node:assert are the test harness
import assert from "node:assert/strict";
import { test } from "node:test";
import { bindConvergence, staleHeads } from "./description-convergence.mjs";
import { markCriteria } from "./description-criteria.mjs";
import { DRAFT_HEAD, ISSUE_NUMBER, MERGED_HEAD } from "./harness/described-pull.mjs";

const NBSP_CODE_POINT = 0xa0;
// The one trailing character that String.trimEnd strips and the space-or-tab rule does not.
const NBSP = String.fromCodePoint(NBSP_CODE_POINT);

test("a criteria heading ending in a non-breaking space is not a section", () => {
  const body = `Closes #${ISSUE_NUMBER}\n\n## Acceptance criteria${NBSP}\n- [ ] E1: first\n`;
  const facts = {
    criteria: [{ label: "E1", text: "E1: first" }],
    rows: [{ id: "E1", status: "pass", headSha: MERGED_HEAD }],
    headSha: MERGED_HEAD,
  };

  assert.equal(markCriteria(body, facts), `${body.trimEnd()}\n\n## Acceptance criteria\n- [x] E1: first\n`);
});

test("a convergence heading ending in a non-breaking space is not a section", () => {
  const body = `## Convergence${NBSP}\n- Handoff: the handoff comment (head ${DRAFT_HEAD})\n`;
  const block = [
    "## Convergence",
    `- Handoff: the implementation handoff comment on #${ISSUE_NUMBER} (head ${MERGED_HEAD})`,
    `- Preflight checkpoint: same handoff record (head ${MERGED_HEAD})`,
    "- Remainder: none",
  ].join("\n");

  assert.deepEqual(staleHeads(body, MERGED_HEAD), []);
  assert.ok(bindConvergence(body, { headSha: MERGED_HEAD, issueNumber: ISSUE_NUMBER }).endsWith(`\n\n${block}\n`));
});

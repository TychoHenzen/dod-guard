// The route of a handoff that names the branch tip (#1412). The resume-state command runs the real post-push proof
// over the #904 body at the tip. A handoff written against another issue body or head reads as stale, so next-ticket
// rebuilds it at that commit and adds none; every other handoff that names the tip stays live for submit-draft-pr.
// biome-ignore-all lint/correctness/noNodejsModules: node:test is the harness
import assert from "node:assert/strict";
import { test } from "node:test";
import { build, evidenceFor } from "./testing/handoff-build-harness.mjs";
import { BODY_TEXT, buildHandoff, HEAD_904, ROWS_904 } from "./testing/handoff-proof-harness.mjs";
import { AFTER, BEFORE, handoffComment, plan, TIP_DATE } from "./testing/resume-fixtures.mjs";
import { runResume } from "./testing/resume-repo.mjs";
import { bodyWithPlannedRow } from "./testing/stale-handoff-bodies.mjs";

// biome-ignore lint/security/noSecrets: A made-up git commit SHA, not a credential.
const OLDER = "3b1f0e2a9c8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f";
const AT_TIP = { tip: HEAD_904, tipDate: TIP_DATE, ahead: 3 };
const SHORT_SHA = 7;
const OLDER_PLAN = 5;
const NEWER_PLAN = 6;
const LIVE_REASON = /passes the post-push proof$/;
const FAILING = "acceptance matrix: R4 has non-passing status failed";
const NEW_ROW_LINES = [
  "planned row R11 has no acceptance matrix row",
  "acceptance matrix: missing passing acceptance row for AC-6",
];

// Classifies the branch at the #904 tip, whose newest handoff is `text`. Without `root` the checkout is no repository,
// so a classification that read the branch's commits to restart it would exit 2.
function resume(t, text, { body = BODY_TEXT, comments = [] } = {}) {
  const result = runResume(t, { comments: [handoffComment(1, text), ...comments], body, tip: AT_TIP });
  if (result.code !== 0) {
    throw new Error(`resume-state exited ${result.code}: ${result.err}`);
  }
  return JSON.parse(result.out);
}

// A handoff that handoff-build.mjs writes at the #904 tip, with every row passing unless `edit` changes the evidence.
async function builtHandoff({ body = BODY_TEXT, edit = () => undefined, previous = null } = {}) {
  const evidence = evidenceFor();
  edit(evidence);
  const built = await build(evidence, body, previous);
  if (built.code !== 0) {
    throw new Error(`handoff-build exited ${built.code}: ${built.err}`);
  }
  return built.out;
}

const withNewRow = (evidence) => {
  evidence.rows.R11 = { observed: "R11 was seen at the head.", status: "pass" };
};
const failingR4 = (evidence) => {
  evidence.rows.R4.status = "failed";
};
// The #904 handoff's rows at the tip, with R4 still bound to an older commit.
function withR4AtOlder(row) {
  if (row.id !== "R4") {
    return row;
  }
  return { ...row, headSha: OLDER };
}

test("E1: a handoff pushed before refinement planned a row is stale, and its rebuild at the tip is live", async (t) => {
  const body = bodyWithPlannedRow();
  const pushed = await builtHandoff();
  const stale = resume(t, pushed, { body });
  assert.equal(stale.state, "stale-handoff");
  assert.deepEqual(stale.remainder, NEW_ROW_LINES);
  const rebuilt = await builtHandoff({ body, edit: withNewRow, previous: pushed });
  assert.ok(rebuilt.includes(`"headSha":"${HEAD_904}"`), rebuilt);
  assert.equal(resume(t, rebuilt, { body }).state, "live-handoff");
});

test("E2: a row bound to an older commit is stale, and its rebuild with every row at the tip is live", async (t) => {
  const pushed = buildHandoff(ROWS_904.map(withR4AtOlder));
  const stale = resume(t, pushed);
  assert.equal(stale.state, "stale-handoff");
  assert.deepEqual(stale.remainder, [`acceptance matrix: R4 is bound to head ${OLDER}, expected ${HEAD_904}`]);
  const rebuilt = await builtHandoff({ previous: pushed });
  assert.equal(resume(t, rebuilt).state, "live-handoff");
});

test("a handoff that names the tip by a shorter SHA is bound to another head, so it is stale", async (t) => {
  const current = await builtHandoff();
  const short = current.replace(`"headSha":"${HEAD_904}"`, `"headSha":"${HEAD_904.slice(0, SHORT_SHA)}"`);
  assert.notEqual(short, current);
  assert.equal(resume(t, short).state, "stale-handoff");
});

test("Keeps: a current handoff stays live, so it goes straight to submit-draft-pr", async (t) => {
  const live = resume(t, await builtHandoff());
  assert.equal(live.state, "live-handoff");
  assert.match(live.reason, LIVE_REASON);
});

test("Keeps: a failing row with no stale line stays live, so submit-draft-pr routes its fix", async (t) => {
  const live = resume(t, await builtHandoff({ edit: failingR4 }));
  assert.equal(live.state, "live-handoff");
  assert.ok(live.reason.endsWith(FAILING), live.reason);
});

test("a failing row beside a newly planned row is rebuilt first, then routes its fix", async (t) => {
  const body = bodyWithPlannedRow();
  const pushed = await builtHandoff({ edit: failingR4 });
  const [planned, missing] = NEW_ROW_LINES;
  assert.deepEqual(resume(t, pushed, { body }).remainder, [planned, FAILING, missing]);
  const edit = (evidence) => {
    failingR4(evidence);
    withNewRow(evidence);
  };
  const rebuilt = resume(t, await builtHandoff({ body, edit, previous: pushed }), { body });
  assert.equal(rebuilt.state, "live-handoff");
  assert.ok(rebuilt.reason.endsWith(FAILING), rebuilt.reason);
});

test("Keeps: a branch whose handoff names its tip is never restarted, stale or live", async (t) => {
  const replaced = [plan(OLDER_PLAN, BEFORE), plan(NEWER_PLAN, AFTER)];
  const current = await builtHandoff();
  assert.equal(resume(t, current, { comments: replaced }).state, "live-handoff");
  const stale = resume(t, current, { body: bodyWithPlannedRow(), comments: replaced });
  assert.equal(stale.state, "stale-handoff");
});

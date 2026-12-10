// What resume does with a handoff that names the branch tip, from the lines the post-push proof prints on it (#1412).
// The proof is stubbed with those lines; resume-state-stale-handoff.test.mjs runs the real one.
// biome-ignore-all lint/correctness/noNodejsModules: node:test is the harness
import assert from "node:assert/strict";
import { test } from "node:test";
import { classify } from "./resume-state-classify.mjs";
import { AFTER, BEFORE, handoff, ME, plan, subjectOf, TIP, TIP_DATE } from "./testing/resume-fixtures.mjs";

const AHEAD = 3;
const OLDER_PLAN = 5;
const NEWER_PLAN = 6;
const AT_TIP = [handoff(1, "6d6c8aa")];
const branchSubjects = () => [subjectOf("task-2")];
const LIVE_REASON = /names the branch tip \w+ and passes the post-push proof$/;
const STALE_REASON = /names the branch tip \w+, but .* written against another issue body or head$/;
// Each line names a planned row the handoff does not match, or a row or lens observed at another head.
const STALE_LINES = [
  "planned row R11 has no acceptance matrix row",
  'acceptance matrix row R3 names contract "AC-3", but its planned row names AC-7',
  "acceptance matrix row R11 is for criterion AC-6, which is absent from the issue body, so it matches no planned row",
  `acceptance matrix: R4 is bound to head 3b1f0e2, expected ${TIP}`,
  `reliability review lens acceptance evidence ev-recovery is bound to no head, expected ${TIP}`,
];
const [NEW_ROW, , , OLDER_ROW] = STALE_LINES;
const FAILING = "acceptance matrix: R4 has non-passing status failed";
const UNPROVEN = "acceptance matrix: R5 has non-passing status unverified";

// What the post-push proof prints, as handoff-proof.mjs builds {outcome, remainder}.
function proofOf(...remainder) {
  if (remainder.length === 0) {
    return { outcome: "verified", remainder };
  }
  return { outcome: "actionable remainder", remainder };
}

const input = (proveHandoff, { comments = AT_TIP, subjects = branchSubjects } = {}) => ({
  comments,
  login: ME,
  tip: TIP,
  tipDate: TIP_DATE,
  ahead: AHEAD,
  branchSubjects: subjects,
  proveHandoff,
});
const provedAs = (proof) => classify(input(() => proof));

test("a handoff that names the tip and passes the post-push proof is live", () => {
  const result = provedAs(proofOf());
  assert.equal(result.state, "live-handoff");
  assert.match(result.reason, LIVE_REASON);
});

test("a handoff that names the tip but a planned row or another head is stale, with the proof's lines", () => {
  for (const line of STALE_LINES) {
    const result = provedAs(proofOf(line));
    assert.equal(result.state, "stale-handoff", line);
    assert.deepEqual(result.remainder, [line]);
    assert.match(result.reason, STALE_REASON);
  }
});

test("one stale line makes the handoff stale beside the lines a new row brings, or a failing row", () => {
  const added = proofOf(NEW_ROW, "acceptance matrix: missing passing acceptance row for AC-6");
  assert.equal(provedAs(added).state, "stale-handoff");
  assert.deepEqual(provedAs(proofOf(FAILING, OLDER_ROW)).remainder, [FAILING, OLDER_ROW]);
});

test("a failing or unproven row with no stale line keeps the handoff live, so submit-draft-pr routes the fix", () => {
  const named = `handoff comment 1 names the branch tip ${TIP}`;
  assert.deepEqual(provedAs(proofOf(FAILING, UNPROVEN)), {
    state: "live-handoff",
    reason: `${named}, and the post-push proof reports actionable remainder: ${FAILING}`,
  });
  const unreadable = { outcome: "parse error", remainder: ["requirements record is missing"] };
  assert.equal(provedAs(unreadable).state, "live-handoff");
});

// The pbi workflow's assess and handoff steps classify with no issue body, so with no prover, and read live-handoff as
// "the handoff names the tip"; a throw there reads as a failed GitHub read (#1425 review).
test("with no prover a handoff that names the tip is live, so a caller with no issue body still reads it", () => {
  const unproved = classify({ comments: AT_TIP, login: ME, tip: TIP, tipDate: "", ahead: 0 });
  assert.deepEqual(unproved, { state: "live-handoff", reason: `handoff comment 1 names the branch tip ${TIP}` });
  assert.equal(classify(input(undefined, { comments: [handoff(1, "1111111")] })).state, "resumable");
});

test("the proof runs only on the author's handoff that names the tip", () => {
  const unproved = () => assert.fail("the post-push proof ran");
  const stateOf = (comments) => classify(input(unproved, { comments })).state;
  assert.equal(stateOf([handoff(1, "1111111")]), "resumable");
  assert.equal(stateOf([handoff(1, "6d6c8aa", "someone-else")]), "resumable");
  assert.equal(stateOf([plan(OLDER_PLAN, AFTER)]), "resumable");
});

test("a stale handoff is rebuilt, never restarted, even after a step plan was replaced after the tip", () => {
  const unread = () => assert.fail("the branch's commits were read");
  const comments = [...AT_TIP, plan(OLDER_PLAN, BEFORE), plan(NEWER_PLAN, AFTER)];
  const result = classify(input(() => proofOf(NEW_ROW), { comments, subjects: unread }));
  assert.equal(result.state, "stale-handoff");
});

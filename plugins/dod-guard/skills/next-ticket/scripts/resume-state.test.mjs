// biome-ignore-all lint/correctness/noNodejsModules: node:test is the harness
import assert from "node:assert/strict";
import { test } from "node:test";
import { classify, pickTip } from "./resume-state-classify.mjs";
import {
  AFTER,
  BEFORE,
  handoff,
  LOCAL_DATE,
  LOCAL_TIP,
  ME,
  ORIGIN,
  plan,
  subjectOf,
  TIP,
  TIP_DATE,
} from "./testing/resume-fixtures.mjs";

const STRANGER = { login: "stranger", association: "NONE" };
const branchSubjects = () => [subjectOf("task-2")];
// The post-push proof passes on every handoff here; resume-state-handoff.test.mjs covers what it reports.
const passes = () => ({ outcome: "verified", remainder: [] });
const classified = (comments, ahead = 3) =>
  classify({ comments, login: ME, tip: TIP, tipDate: TIP_DATE, ahead, branchSubjects, proveHandoff: passes });
const stateOf = (comments, ahead) => classified(comments, ahead).state;

test("a handoff by the author that names the tip and passes the post-push proof is live", () => {
  assert.equal(stateOf([handoff(1, "6d6c8aa")]), "live-handoff");
  assert.equal(stateOf([handoff(1, "6d6c8aa"), plan(2, BEFORE), plan(3, AFTER)]), "live-handoff");
});

test("a handoff at another head, or by another author, is not live", () => {
  assert.equal(stateOf([handoff(1, "1111111")]), "resumable");
  assert.equal(stateOf([handoff(1, "6d6c8aa", "someone-else")]), "resumable");
});

test("a task plan replaced after the tip on a branch that holds work is superseded", () => {
  const result = classified([plan(5, BEFORE), plan(6, AFTER)]);
  assert.equal(result.state, "superseded");
  assert.match(result.reason, /step plan comment 6 for task-2 replaced an earlier plan/);
  assert.match(result.reason, /the branch holds that task's commit "feat: build task-2 \(#1\)"$/);
});

test("a first plan for a task posted after the tip is not a replacement", () => {
  assert.equal(stateOf([plan(5, AFTER)]), "resumable");
  assert.equal(stateOf([plan(5, AFTER, { task: "task-1" }), plan(6, AFTER)]), "resumable");
});

test("a replacement before the tip, a branch with no work, or an untrusted author is not superseded", () => {
  assert.equal(stateOf([plan(5, "2026-11-05T08:00:00Z"), plan(6, BEFORE)]), "resumable");
  assert.equal(stateOf([plan(5, BEFORE), plan(6, AFTER)], 0), "resumable");
  assert.equal(stateOf([plan(5, BEFORE, STRANGER), plan(6, AFTER, STRANGER)]), "resumable");
});

test("the branch's commits are read only when a replaced plan could restart the branch", () => {
  const unread = () => assert.fail("the branch's commits were read");
  const state = (comments, ahead = 3) =>
    classify({ comments, login: ME, tip: TIP, tipDate: TIP_DATE, ahead, branchSubjects: unread, proveHandoff: passes })
      .state;
  assert.equal(state([handoff(1, "6d6c8aa"), plan(5, BEFORE), plan(6, AFTER)]), "live-handoff");
  assert.equal(state([plan(5, AFTER)]), "resumable");
  assert.equal(state([plan(5, BEFORE), plan(6, AFTER)], 0), "resumable");
});

const local = (unpushed, behind) => ({ tip: LOCAL_TIP, tipDate: LOCAL_DATE, ahead: 2, unpushed, behind });

test("the tip is the local branch only when it holds commits its origin lacks", () => {
  assert.deepEqual(pickTip(ORIGIN, undefined), ORIGIN);
  assert.deepEqual(pickTip(ORIGIN, local(0, 0)), ORIGIN);
  assert.deepEqual(pickTip(ORIGIN, local(0, 4)), ORIGIN);
  assert.deepEqual(pickTip(ORIGIN, local(2, 0)), { tip: LOCAL_TIP, tipDate: LOCAL_DATE, ahead: 2 });
  assert.throws(() => pickTip(ORIGIN, local(2, 1)), /diverged \(2 unpushed, 1 not pulled\)/);
});

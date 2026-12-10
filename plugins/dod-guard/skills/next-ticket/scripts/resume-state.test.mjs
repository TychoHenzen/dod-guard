// biome-ignore-all lint/correctness/noNodejsModules: node:test is the harness and the CLI runs under Node.js
import assert from "node:assert/strict";
import { test } from "node:test";
import { withDatedRepo } from "../../../lib/harness/dated-repo.mjs";
import { classify, pickTip } from "./resume-state-classify.mjs";
import { makeBranch, runResume } from "./testing/resume-repo.mjs";

const ME = "TychoHenzen";
// biome-ignore lint/security/noSecrets: A made-up git commit SHA, not a credential.
const TIP = "6d6c8aa1b2c3d4e5f60718293a4b5c6d7e8f9012";
const TIP_DATE = "2026-11-05T10:00:00Z";
const BEFORE = "2026-11-05T09:00:00Z";
const AFTER = "2026-11-05T12:00:00Z";
const STRANGER = { login: "stranger", association: "NONE" };
const MATRIX = (head) => `## Acceptance matrix\n\n\`\`\`json\n[{"id":"R1","headSha":"${head}"}]\n\`\`\`\n`;
// The file every plan below names, which the branch changed, so only the rule a case is about can keep the branch.
const WORK = "lib/a.mjs";

function comment({ id, createdAt, body, login = ME, association = "OWNER" }) {
  // biome-ignore lint/style/useNamingConvention: GitHub's comment shape uses snake_case keys.
  return { id, created_at: createdAt, user: { login }, author_association: association, body };
}
const handoffBody = (head) => `## Implementation handoff\n\n- task-1 done\n\n${MATRIX(head)}`;
const handoff = (id, head, login = ME) => comment({ id, createdAt: AFTER, body: handoffBody(head), login });
const planBody = (task) => `## Step plan: ${task}\n\nFile: ${WORK}\n\nbody`;
const plan = (id, createdAt, { task = "task-2", login = ME, association = "OWNER" } = {}) =>
  comment({ id, createdAt, body: planBody(task), login, association });
const changedFiles = () => [WORK];
const classified = (comments, ahead = 3) =>
  classify({ comments, login: ME, tip: TIP, tipDate: TIP_DATE, ahead, changedFiles });
const stateOf = (comments, ahead) => classified(comments, ahead).state;

test("a handoff by the author that names the tip is live", () => {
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
  assert.match(result.reason, /the branch changed lib\/a\.mjs, which that task's plans name$/);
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

test("the branch's files are read only when a replaced plan could restart the branch", () => {
  const unread = () => assert.fail("the branch's changed files were read");
  const state = (comments, ahead = 3) =>
    classify({ comments, login: ME, tip: TIP, tipDate: TIP_DATE, ahead, changedFiles: unread }).state;
  assert.equal(state([handoff(1, "6d6c8aa"), plan(5, BEFORE), plan(6, AFTER)]), "live-handoff");
  assert.equal(state([plan(5, AFTER)]), "resumable");
  assert.equal(state([plan(5, BEFORE), plan(6, AFTER)], 0), "resumable");
});

const FAKE_TIP = { tip: TIP, tipDate: TIP_DATE, ahead: 3 };
const run = (t, raw, extra = []) => runResume(t, { raw, tip: FAKE_TIP, extra });

test("the command prints one JSON line for slurped pages and a plain array", async (t) => {
  await withDatedRepo((root) => {
    const tip = makeBranch(root, [{ [WORK]: "work\n" }], TIP_DATE);
    const result = runResume(t, { root, comments: [[plan(5, BEFORE)], [plan(6, AFTER)]], tip });
    assert.equal(result.code, 0, result.err);
    assert.equal(JSON.parse(result.out).state, "superseded");
    assert.equal(JSON.parse(runResume(t, { root, comments: [], tip }).out).state, "resumable");
  });
});

test("the command exits 2 on malformed JSON, a non-array, and a bad --ahead", (t) => {
  assert.equal(run(t, "{oops").code, 2);
  assert.equal(run(t, "{}").code, 2);
  const bad = run(t, "[]", ["--ahead=-1"]);
  assert.equal(bad.code, 2);
  assert.match(bad.err, /usage: node resume-state\.mjs/);
});

test("the command exits 2 without --root or --default, and when git cannot read the branch's files", (t) => {
  const replaced = JSON.stringify([plan(5, BEFORE), plan(6, AFTER)]);
  assert.equal(run(t, "[]", ["--root="]).code, 2);
  assert.equal(run(t, "[]", ["--default"]).code, 2);
  const unreadable = run(t, replaced);
  assert.equal(unreadable.code, 2);
  assert.match(unreadable.err, /^git diff --name-only/);
});

const ORIGIN = { tip: TIP, tipDate: TIP_DATE, ahead: 0 };
// biome-ignore lint/security/noSecrets: A made-up git commit SHA, not a credential.
const LOCAL_TIP = "90177339aabbccddeeff00112233445566778899";
const LOCAL_DATE = "2026-11-05T11:00:00Z";
const local = (unpushed, behind) => ({ tip: LOCAL_TIP, tipDate: LOCAL_DATE, ahead: 2, unpushed, behind });

test("the tip is the local branch only when it holds commits its origin lacks", () => {
  assert.deepEqual(pickTip(ORIGIN, undefined), ORIGIN);
  assert.deepEqual(pickTip(ORIGIN, local(0, 0)), ORIGIN);
  assert.deepEqual(pickTip(ORIGIN, local(0, 4)), ORIGIN);
  assert.deepEqual(pickTip(ORIGIN, local(2, 0)), { tip: LOCAL_TIP, tipDate: LOCAL_DATE, ahead: 2 });
  assert.throws(() => pickTip(ORIGIN, local(2, 1)), /diverged \(2 unpushed, 1 not pulled\)/);
});

const LOCAL_FLAGS = ({ tip, tipDate, ahead }, unpushed, behind) => [
  `--local-tip=${tip}`,
  `--local-tip-date=${tipDate}`,
  `--local-ahead=${ahead}`,
  `--unpushed=${unpushed}`,
  `--behind=${behind}`,
];

test("unpushed work written before a replaced plan reads superseded although origin holds no work", async (t) => {
  await withDatedRepo((root) => {
    const localTip = makeBranch(root, [{ [WORK]: "one\n" }, { [WORK]: "two\n" }], LOCAL_DATE);
    const comments = [plan(5, BEFORE), plan(6, AFTER)];
    assert.equal(JSON.parse(runResume(t, { root, comments, tip: ORIGIN }).out).state, "resumable");
    const result = runResume(t, { root, comments, tip: ORIGIN, extra: LOCAL_FLAGS(localTip, 2, 0) });
    assert.equal(result.code, 0, result.err);
    const replaced = `step plan comment 6 for task-2 replaced an earlier plan after the branch tip ${localTip.tip}`;
    assert.deepEqual(JSON.parse(result.out), {
      state: "superseded",
      reason: `${replaced}, and the branch changed ${WORK}, which that task's plans name`,
    });
  });
});

const FAKE_LOCAL = { tip: LOCAL_TIP, tipDate: LOCAL_DATE, ahead: 2 };

test("a local branch at its origin keeps the pushed tip, so its handoff stays live", (t) => {
  const result = run(t, JSON.stringify([handoff(1, "6d6c8aa")]), LOCAL_FLAGS(FAKE_LOCAL, 0, 0));
  assert.equal(JSON.parse(result.out).state, "live-handoff");
});

test("the command exits 2 on partial local flags, a bad local count, and a diverged branch", (t) => {
  assert.equal(run(t, "[]", LOCAL_FLAGS(FAKE_LOCAL, 2, 0).slice(1)).code, 2);
  assert.equal(run(t, "[]", LOCAL_FLAGS(FAKE_LOCAL, -1, 0)).code, 2);
  const diverged = run(t, "[]", LOCAL_FLAGS(FAKE_LOCAL, 2, 1));
  assert.equal(diverged.code, 2);
  assert.match(diverged.err, /have diverged/);
});

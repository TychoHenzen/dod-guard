// The resume-state command: its flags, its output, and the tip it classifies.
// biome-ignore-all lint/correctness/noNodejsModules: node:test is the harness and the CLI runs under Node.js
import assert from "node:assert/strict";
import { test } from "node:test";
import { withDatedRepo } from "../../../lib/harness/dated-repo.mjs";
import {
  AFTER,
  BEFORE,
  handoff,
  LOCAL_DATE,
  LOCAL_TIP,
  ORIGIN,
  plan,
  TIP,
  TIP_DATE,
  WORK,
} from "./testing/resume-fixtures.mjs";
import { makeBranch, runResume } from "./testing/resume-repo.mjs";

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

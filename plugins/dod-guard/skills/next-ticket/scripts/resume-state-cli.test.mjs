// The resume-state command: its flags, its output, and the tip it classifies.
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
  subjectOf,
  TIP,
  TIP_DATE,
  WORK,
} from "./testing/resume-fixtures.mjs";
import { makeBranch, runResume } from "./testing/resume-repo.mjs";

const FAKE_TIP = { tip: TIP, tipDate: TIP_DATE, ahead: 3 };
const run = (t, raw, extra = []) => runResume(t, { raw, tip: FAKE_TIP, extra });
const TASK_2 = subjectOf("task-2");
const work = (subject, text) => ({ subject, files: { [WORK]: text } });
const BODY_FLAG = /--body-file=<value>/;
const UNREADABLE_BODY = /^cannot read --body-file no-such-body\.md/;

test("the command prints one JSON line for slurped pages and a plain array", async (t) => {
  await withDatedRepo((root) => {
    const tip = makeBranch(root, [work(TASK_2, "work\n")], TIP_DATE);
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

// Windows PowerShell 5.1 `>` writes the comments file as UTF-16 with a byte-order mark.
test("a comments file marked as UTF-16 or UTF-8 gives the result the unmarked file gives", (t) => {
  const text = JSON.stringify([handoff(1, TIP)]);
  const unmarked = run(t, text);
  assert.equal(JSON.parse(unmarked.out).state, "live-handoff", unmarked.out);
  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]);
  const utf8 = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text, "utf8")]);
  for (const raw of [utf16, utf8]) {
    const marked = run(t, raw);
    assert.equal(marked.code, 0, marked.err);
    assert.equal(marked.out, unmarked.out);
  }
});

test("a comments file that is not UTF-8 text is refused by name", (t) => {
  const refused = run(t, Buffer.from([0x5b, 0xe9, 0x5d]));
  assert.equal(refused.code, 2);
  assert.match(refused.err, /^--comments-file \S+ is not UTF-8 text/);
});

test("the command exits 2 without a readable --body-file, and on a bare --children", (t) => {
  const missing = run(t, "[]", ["--body-file"]);
  assert.equal(missing.code, 2);
  assert.match(missing.err, BODY_FLAG);
  assert.match(run(t, "[]", ["--body-file=no-such-body.md"]).err, UNREADABLE_BODY);
  assert.equal(run(t, "[]", ["--children"]).code, 2);
});

test("the command exits 2 without --root or --default, and when git cannot read the branch's commits", (t) => {
  const replaced = JSON.stringify([plan(5, BEFORE), plan(6, AFTER)]);
  assert.equal(run(t, "[]", ["--root="]).code, 2);
  assert.equal(run(t, "[]", ["--default"]).code, 2);
  const unreadable = run(t, replaced);
  assert.equal(unreadable.code, 2);
  assert.match(unreadable.err, /^git log /);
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
    const localTip = makeBranch(root, [work(TASK_2, "one\n"), work("fix: tidy task-2 (#1)", "two\n")], LOCAL_DATE);
    const comments = [plan(5, BEFORE), plan(6, AFTER)];
    assert.equal(JSON.parse(runResume(t, { root, comments, tip: ORIGIN }).out).state, "resumable");
    const result = runResume(t, { root, comments, tip: ORIGIN, extra: LOCAL_FLAGS(localTip, 2, 0) });
    assert.equal(result.code, 0, result.err);
    const replaced = `step plan comment 6 for task-2 replaced an earlier plan after the branch tip ${localTip.tip}`;
    assert.deepEqual(JSON.parse(result.out), {
      state: "superseded",
      reason: `${replaced}, and the branch holds that task's commit "${TASK_2}"`,
    });
  });
});

const FAKE_LOCAL = { tip: LOCAL_TIP, tipDate: LOCAL_DATE, ahead: 2 };

test("a local branch at its origin keeps the pushed tip, so its handoff stays live", (t) => {
  const result = run(t, JSON.stringify([handoff(1, TIP)]), LOCAL_FLAGS(FAKE_LOCAL, 0, 0));
  assert.equal(JSON.parse(result.out).state, "live-handoff", result.out);
});

test("the command exits 2 on partial local flags, a bad local count, and a diverged branch", (t) => {
  assert.equal(run(t, "[]", LOCAL_FLAGS(FAKE_LOCAL, 2, 0).slice(1)).code, 2);
  assert.equal(run(t, "[]", LOCAL_FLAGS(FAKE_LOCAL, -1, 0)).code, 2);
  const diverged = run(t, "[]", LOCAL_FLAGS(FAKE_LOCAL, 2, 1));
  assert.equal(diverged.code, 2);
  assert.match(diverged.err, /have diverged/);
});

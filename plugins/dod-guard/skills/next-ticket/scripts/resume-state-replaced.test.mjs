// A step plan replaced after the branch tip restarts the branch only when it replaces work the branch holds (#1403).
// The cases copy the shapes of CardCleaner#495, CardCleaner#498 and dod-guard#1202, where the branch was restarted.
// biome-ignore-all lint/correctness/noNodejsModules: node:test is the harness and the CLI runs under Node.js
import assert from "node:assert/strict";
import { test } from "node:test";
import { git, withDatedRepo } from "../../../lib/harness/dated-repo.mjs";
import { classify } from "./resume-state-classify.mjs";
import { ME } from "./testing/resume-fixtures.mjs";
import { BRANCH, makeBranch, runResume } from "./testing/resume-repo.mjs";

const TIP_DATE = "2026-11-30T14:45:37Z";
const BEFORE = "2026-11-24T05:33:25Z";
const AFTER = "2026-11-30T15:20:38Z";
// biome-ignore lint/security/noSecrets: the git commit SHA of CardCleaner#498's branch tip, not a credential.
const TIP_498 = "d4e41cc8a578298f09186751a82ae8d03501eeb5";
const T1_FILES = ["Tests/TestUtilities/Helpers/EngineErrorLog.cs", "Tests/TestUtilities/Helpers/EngineErrorLogTest.cs"];
// CardCleaner#495's tasks T1 to T4, in order, each with the one file its plan names. The branch held T1 to T3.
const SAVE_FILES = [
  "Tests/Features/SaveSlots/Services/SaveGame/GameSaveServiceLoadTest.cs",
  "Scripts/Features/SaveSlots/Services/SaveGame/SavedCards.cs",
  "Scripts/Features/SaveSlots/Services/SaveGame/GameSaveService.cs",
  "docs/PERSISTENCE.md",
];
const DELIVERED = SAVE_FILES.slice(0, -1);
const T4_FILE = SAVE_FILES.at(-1);

function plan(id, createdAt, { task, files, intro = "" }) {
  const lines = [`## Step plan: ${task}`, "", intro, "", ...files.map((file) => `File: ${file}`), "Commit: c"];
  // biome-ignore lint/style/useNamingConvention: GitHub's comment shape uses snake_case keys.
  return { id, created_at: createdAt, user: { login: ME }, author_association: "OWNER", body: lines.join("\n") };
}

// CardCleaner#498's replacement T1 plan opened with this line, naming the branch tip and the master it started from.
const baseLine = (tip, master) =>
  `Base: branch \`${BRANCH}\` at its newest commit \`${tip}\` (master \`${master}\` plus the two commits). ` +
  "Edit on top of it; rewrite no commit.";

const stateOf = (comments, changed, tip = TIP_498) =>
  classify({ comments, login: ME, tip, tipDate: TIP_DATE, ahead: 3, changedFiles: () => changed }).state;

test("E1: a replaced plan for a task with no commit on the branch is resumable", () => {
  const first = SAVE_FILES.map((file, index) => plan(index + 1, BEFORE, { task: `T${index + 1}`, files: [file] }));
  const t4Again = plan(SAVE_FILES.length + 1, AFTER, { task: "T4", files: [T4_FILE] });
  assert.equal(stateOf([...first, t4Again], DELIVERED), "resumable");
  assert.equal(stateOf([...first, t4Again], SAVE_FILES), "superseded");
});

test("E1: the command keeps a branch whose commits are for another task than the replaced plan", async (t) => {
  await withDatedRepo((root) => {
    const record = "plugins/dod-guard/lib/refine-request-record.mjs";
    const tip = makeBranch(root, [{ [record]: "export {};\n" }], TIP_DATE);
    const readiness = "plugins/dod-guard/lib/queue-readiness.mjs";
    const task2 = (id, at) => plan(id, at, { task: "task-2", files: [readiness] });
    const comments = [plan(1, BEFORE, { task: "task-1", files: [record] }), task2(2, BEFORE), task2(3, AFTER)];
    const result = runResume(t, { root, comments, tip });
    assert.equal(result.code, 0, result.err);
    assert.equal(JSON.parse(result.out).state, "resumable");
  });
});

test("E2: a replaced plan whose Base line names the branch's newest commit is resumable", () => {
  const replaced = [
    plan(1, BEFORE, { task: "T1", files: T1_FILES }),
    plan(2, AFTER, { task: "T1", files: T1_FILES, intro: baseLine("d4e41cc8", "a3d1dcbc") }),
  ];
  assert.equal(stateOf(replaced, T1_FILES), "resumable");
});

test("E2: the command keeps a branch whose replaced plan edits on top of its tip", async (t) => {
  await withDatedRepo((root) => {
    const tip = makeBranch(root, [{ [T1_FILES[0]]: "one\n" }, { [T1_FILES[1]]: "two\n" }], TIP_DATE);
    const intro = baseLine(tip.tip.slice(0, 8), git(root, ["rev-parse", "--short=8", "origin/master"]));
    const first = plan(1, BEFORE, { task: "T1", files: T1_FILES });
    const comments = [first, plan(2, AFTER, { task: "T1", files: T1_FILES, intro })];
    const result = runResume(t, { root, comments, tip });
    assert.equal(result.code, 0, result.err);
    assert.equal(JSON.parse(result.out).state, "resumable");
  });
});

test("Keeps: a replaced plan for delivered work that does not build on the newest commit is superseded", () => {
  const replacedWith = (intro) => [
    plan(1, BEFORE, { task: "T1", files: T1_FILES }),
    plan(2, AFTER, { task: "T1", files: T1_FILES, intro }),
  ];
  assert.equal(stateOf(replacedWith(""), T1_FILES), "superseded");
  assert.equal(stateOf(replacedWith("Base: master `a3d1dcbc`. Start over."), T1_FILES), "superseded");
  assert.equal(stateOf(replacedWith("Base: the branch's first commit `5625011c`."), T1_FILES), "superseded");
  assert.equal(stateOf(replacedWith("Base: master.\nThis drops the design in `d4e41cc8`."), T1_FILES), "superseded");
});

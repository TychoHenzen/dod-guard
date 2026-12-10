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
const T1_COMMIT = "test: add an engine error log helper for tests (#498)";
const T1_REPLAN = "test: read Godot's log file in the engine error log helper (#498)";
// dod-guard#1202's first two tasks. The branch held only the task-1 commit, and it changed a file both plans name.
const REFINE_TASKS = [
  "feat(dod-guard): define the refine request record (#1202)",
  "feat(goal-sdlc): send a Todo root with a refine request to refinement (#1202)",
];
// CardCleaner#495's tasks T1 to T4, in order, with each plan's Commit line. The branch held the commits of T1 to T3.
const SAVE_COMMITS = [
  "test: pin the game save load order and held-card exclusion (#495)",
  "refactor: add SavedCards, the cards part of the game save (#495)",
  "refactor: split GameSaveService.Load into one step per saved part (#495)",
  "docs: describe the per-part load steps of the game save (#495)",
];
const DELIVERED = SAVE_COMMITS.slice(0, -1);
const T4_COMMIT = SAVE_COMMITS.at(-1);

function plan(id, createdAt, { task, files = ["docs/PERSISTENCE.md"], commit, intro = "" }) {
  const lines = [`## Step plan: ${task}`, "", intro, "", ...files.map((file) => `File: ${file}`), `Commit: ${commit}`];
  // biome-ignore lint/style/useNamingConvention: GitHub's comment shape uses snake_case keys.
  return { id, created_at: createdAt, user: { login: ME }, author_association: "OWNER", body: lines.join("\n") };
}

// CardCleaner#498's replacement T1 plan opened with this line, naming the branch tip and the master it started from.
const baseLine = (tip, master) =>
  `Base: branch \`${BRANCH}\` at its newest commit \`${tip}\` (master \`${master}\` plus the two commits). ` +
  "Edit on top of it; rewrite no commit.";

const stateOf = (comments, subjects, tip = TIP_498) =>
  classify({ comments, login: ME, tip, tipDate: TIP_DATE, ahead: 3, branchSubjects: () => subjects }).state;

test("E1: a replaced plan for a task with no commit on the branch is resumable", () => {
  const first = SAVE_COMMITS.map((commit, index) => plan(index + 1, BEFORE, { task: `T${index + 1}`, commit }));
  const t4Again = plan(SAVE_COMMITS.length + 1, AFTER, { task: "T4", commit: T4_COMMIT });
  assert.equal(stateOf([...first, t4Again], DELIVERED), "resumable");
  assert.equal(stateOf([...first, t4Again], SAVE_COMMITS), "superseded");
});

test("E1: the command keeps a branch whose only commit changed a file the replaced plan also names", async (t) => {
  await withDatedRepo((root) => {
    const [record, shared] = ["plugins/dod-guard/lib/refine-request-record.mjs", "plugins/dod-guard/AGENTS.md"];
    const files = { [record]: "export {};\n", [shared]: "record\n" };
    const tip = makeBranch(root, [{ subject: REFINE_TASKS[0], files }], TIP_DATE);
    const readiness = "plugins/dod-guard/lib/queue-readiness.mjs";
    const task2 = { task: "task-2", files: [readiness, shared], commit: REFINE_TASKS[1] };
    const first = plan(1, BEFORE, { task: "task-1", files: [record, shared], commit: REFINE_TASKS[0] });
    const result = runResume(t, { root, comments: [first, plan(2, BEFORE, task2), plan(3, AFTER, task2)], tip });
    assert.equal(result.code, 0, result.err);
    assert.equal(JSON.parse(result.out).state, "resumable");
  });
});

test("E2: a replaced plan whose Base line names the branch's newest commit is resumable", () => {
  const replaced = [
    plan(1, BEFORE, { task: "T1", files: T1_FILES, commit: T1_COMMIT }),
    plan(2, AFTER, { task: "T1", files: T1_FILES, commit: T1_REPLAN, intro: baseLine("d4e41cc8", "a3d1dcbc") }),
  ];
  assert.equal(stateOf(replaced, [T1_COMMIT]), "resumable");
});

test("E2: the command keeps a branch whose replaced plan edits on top of its tip", async (t) => {
  await withDatedRepo((root) => {
    const commits = [{ subject: T1_COMMIT, files: { [T1_FILES[0]]: "one\n", [T1_FILES[1]]: "two\n" } }];
    const tip = makeBranch(root, commits, TIP_DATE);
    const intro = baseLine(tip.tip.slice(0, 8), git(root, ["rev-parse", "--short=8", "origin/master"]));
    const first = plan(1, BEFORE, { task: "T1", files: T1_FILES, commit: T1_COMMIT });
    const comments = [first, plan(2, AFTER, { task: "T1", files: T1_FILES, commit: T1_REPLAN, intro })];
    const result = runResume(t, { root, comments, tip });
    assert.equal(result.code, 0, result.err);
    assert.equal(JSON.parse(result.out).state, "resumable");
  });
});

test("Keeps: a replaced plan for delivered work that does not build on the newest commit is superseded", () => {
  const replacedWith = (intro) => [
    plan(1, BEFORE, { task: "T1", files: T1_FILES, commit: T1_COMMIT }),
    plan(2, AFTER, { task: "T1", files: T1_FILES, commit: T1_REPLAN, intro }),
  ];
  assert.equal(stateOf(replacedWith(""), [T1_COMMIT]), "superseded");
  assert.equal(stateOf(replacedWith("Base: master `a3d1dcbc`. Start over."), [T1_COMMIT]), "superseded");
  assert.equal(stateOf(replacedWith("Base: the branch's first commit `5625011c`."), [T1_COMMIT]), "superseded");
  assert.equal(stateOf(replacedWith("Base: master.\nThis drops the design in `d4e41cc8`."), [T1_COMMIT]), "superseded");
});

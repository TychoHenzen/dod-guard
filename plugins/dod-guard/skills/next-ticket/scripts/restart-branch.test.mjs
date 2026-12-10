// biome-ignore-all lint/correctness/noNodejsModules: node:test is the harness and the CLI runs as a Node.js process
import assert from "node:assert/strict";
import { test } from "node:test";
import { commitAt, git, withDatedRepo } from "../../../lib/harness/dated-repo.mjs";
import { classify } from "./resume-state-classify.mjs";
import { branchSubjects } from "./resume-state-git.mjs";
import { BRANCH, exitCode, makeScenario, OLD_DESIGN, RESTART_DATE, runRestart, SHOP } from "./testing/restart-repo.mjs";

const ME = "TychoHenzen";
const FIRST_PLAN = 5;
const REPLACEMENT_PLAN = 6;
const MERGE_TREE = ["merge-tree", "--write-tree", "--name-only", "origin/master", "HEAD"];

// How the superseded restart worked before: the default branch's files in one commit whose only parent is the old tip.
function restartWithOneParent(root) {
  git(root, ["restore", "--source=origin/master", "--staged", "--worktree", "--", "."]);
  git(root, ["commit", "-q", "-m", "chore: restart #645 from master after a superseded design"]);
}

test("a one-parent restart keeps the old merge base and conflicts on a file master added", async () => {
  await withDatedRepo((root) => {
    makeScenario(root);
    restartWithOneParent(root);
    commitAt(root, RESTART_DATE, { [SHOP]: "new work\n" });
    assert.equal(exitCode(root, ["merge-base", "--is-ancestor", "origin/master", "HEAD"]), 1);
    assert.equal(exitCode(root, MERGE_TREE), 1);
  });
});

test("E1: a restarted branch contains master and its files equal master's", async () => {
  await withDatedRepo((root) => {
    makeScenario(root);
    assert.equal(exitCode(root, ["merge-base", "--is-ancestor", "origin/master", "HEAD"]), 1);
    const result = runRestart(root);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(exitCode(root, ["merge-base", "--is-ancestor", "origin/master", "HEAD"]), 0);
    assert.equal(exitCode(root, ["diff", "--quiet", "origin/master", "HEAD"]), 0);
    assert.equal(git(root, ["rev-list", "--count", "HEAD..origin/master"]), "0");
    assert.equal(git(root, ["status", "--porcelain"]), "");
  });
});

test("E2: new work after a restart merges into master with no conflict and lists only that file", async () => {
  await withDatedRepo((root) => {
    makeScenario(root);
    assert.equal(runRestart(root).status, 0);
    commitAt(root, RESTART_DATE, { [SHOP]: "new work\n" });
    assert.equal(exitCode(root, MERGE_TREE), 0);
    assert.deepEqual(git(root, ["diff", "--name-only", "origin/master...HEAD"]).split("\n"), [SHOP]);
  });
});

test("Keeps: the restart keeps the old commits as history and moves only the branch, forward", async () => {
  await withDatedRepo((root) => {
    const { oldTip, master } = makeScenario(root);
    const refsBefore = git(root, ["for-each-ref", "--format=%(refname) %(objectname)"]).split("\n");
    const result = runRestart(root);
    const outcome = JSON.parse(result.stdout);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(git(root, ["rev-list", "--parents", "-n", "1", "HEAD"]).split(" ").slice(1), [oldTip, master]);
    assert.equal(exitCode(root, ["merge-base", "--is-ancestor", oldTip, "HEAD"]), 0);
    const refsAfter = git(root, ["for-each-ref", "--format=%(refname) %(objectname)"]).split("\n");
    assert.deepEqual(
      refsAfter.filter((line) => !refsBefore.includes(line)),
      [`refs/heads/${BRANCH} ${outcome.commit}`],
    );
    assert.deepEqual(
      refsBefore.filter((line) => !refsAfter.includes(line)),
      [`refs/heads/${BRANCH} ${oldTip}`],
    );
  });
});

// Each plan names the old design's commit, which the branch holds, so a replaced plan replaces the branch's work.
function comment(id, createdAt) {
  const body = `## Step plan: task-1\n\nFile: src/old-design.txt\nCommit: ${OLD_DESIGN}\n\nbody`;
  // biome-ignore lint/style/useNamingConvention: GitHub's comment shape uses snake_case keys.
  return { id, created_at: createdAt, user: { login: ME }, author_association: "OWNER", body };
}

// The branch as resume reads it: its tip, the tip's date, its distance from master and its commits since.
function classified(root, comments) {
  const tip = git(root, ["rev-parse", "HEAD"]);
  const tipDate = git(root, ["log", "-1", "--format=%cI"]);
  const ahead = Number(git(root, ["rev-list", "--count", "origin/master..HEAD"]));
  const subjects = () => branchSubjects({ root, defaultBranch: "master", tip });
  return classify({ comments, login: ME, tip, tipDate, ahead, branchSubjects: subjects });
}

test("Keeps: a design replacement restarts the branch, keeps its commits, and resumes after", async () => {
  await withDatedRepo((root) => {
    const { oldTip } = makeScenario(root);
    const comments = [comment(FIRST_PLAN, "2026-01-10T00:00:00Z"), comment(REPLACEMENT_PLAN, "2026-02-01T00:00:00Z")];
    assert.equal(classified(root, comments).state, "superseded");
    assert.equal(runRestart(root).status, 0);
    assert.equal(exitCode(root, ["merge-base", "--is-ancestor", oldTip, "HEAD"]), 0);
    assert.equal(classified(root, comments).state, "resumable");
  });
});

test("Keeps: a plan replaced after a restart replaces only the work committed after the restart", async () => {
  await withDatedRepo((root) => {
    makeScenario(root);
    assert.equal(runRestart(root).status, 0);
    const replaced = [comment(FIRST_PLAN, "2026-01-10T00:00:00Z"), comment(REPLACEMENT_PLAN, "2026-03-02T00:00:00Z")];
    assert.equal(classified(root, replaced).state, "resumable");
    commitAt(root, "2026-03-03T00:00:00Z", { "src/old-design.txt": "rebuilt\n" }, OLD_DESIGN);
    const again = [...replaced, comment(REPLACEMENT_PLAN + 1, "2026-03-04T00:00:00Z")];
    assert.equal(classified(root, again).state, "superseded");
  });
});

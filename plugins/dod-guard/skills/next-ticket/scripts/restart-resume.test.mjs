// How resume classifies a branch around a restart: a replaced plan restarts the branch, and the commits before the
// newest restart commit hold no work, so a later replaced plan restarts it again only for work committed after it.
// biome-ignore-all lint/correctness/noNodejsModules: node:test is the harness and the CLI runs as a Node.js process
import assert from "node:assert/strict";
import { test } from "node:test";
import { commitIndex, git, stageFiles, withDatedRepo } from "../../../lib/harness/dated-repo.mjs";
import { classify } from "./resume-state-classify.mjs";
import { branchSubjects } from "./resume-state-git.mjs";
import { exitCode, makeScenario, OLD_DESIGN, runRestart } from "./testing/restart-repo.mjs";

const ME = "TychoHenzen";
const FIRST_PLAN = 5;
const REPLACEMENT_PLAN = 6;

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
    stageFiles(root, { "src/old-design.txt": "rebuilt\n" });
    commitIndex(root, "2026-03-03T00:00:00Z", OLD_DESIGN);
    const again = [...replaced, comment(REPLACEMENT_PLAN + 1, "2026-03-04T00:00:00Z")];
    assert.equal(classified(root, again).state, "superseded");
  });
});

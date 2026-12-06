// Real-repository steps shared by the tests that run LocalGit's cleanup in a checkout.
// biome-ignore lint/correctness/noNodejsModules: LocalGit runs git in the current directory.
import process from "node:process";
import { commit, sh } from "../conflict-triage.test-support.mjs";
import { LocalGit } from "../local-git.mjs";
import { TARGET_BRANCH } from "./local-git-fixture.mjs";
import { mergeOnOrigin } from "./submodule-fixture.mjs";

// LocalGit runs git in the current directory, as complete-pr does after --repo-dir.
function cleanupIn(checkout) {
  const previous = process.cwd();
  process.chdir(checkout);
  try {
    return new LocalGit().cleanupBranch(TARGET_BRANCH, "master");
  } finally {
    process.chdir(previous);
  }
}

// The PBI branch leaves Assets alone while master moves it, which is the case
// where the switch to master used to leave the old Assets commit checked out.
function branchBehindAssetsMove(repos, checkout) {
  sh(checkout, ["switch", "-q", "-c", TARGET_BRANCH]);
  commit(checkout, { "feature.txt": "feature\n" }, "feature");
  sh(checkout, ["push", "-q", "origin", TARGET_BRANCH]);
  mergeOnOrigin(repos, TARGET_BRANCH, repos.second);
}

export { branchBehindAssetsMove, cleanupIn };

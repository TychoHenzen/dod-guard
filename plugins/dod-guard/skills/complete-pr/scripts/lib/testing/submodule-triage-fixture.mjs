// A conflict triage scenario in a repository with an Assets submodule: the PBI
// branch leaves Assets alone, master moves it, and both sides change the same
// text file, so the triage runs its full flow over a submodule change.
import { BRANCH, commit, REPOSITORY, sh } from "../conflict-triage.test-support.mjs";
import { createGitRunner } from "../conflict-triage-git.mjs";
import { commitWithAssets, createSubmoduleOrigin } from "./submodule-fixture.mjs";

// masterAssets defaults to the submodule's second commit; pass another SHA for
// a pointer git cannot check out.
export function createSubmoduleTriage({ base, branch, master, masterAssets } = {}) {
  const repos = createSubmoduleOrigin(base ?? { "src/value.txt": "one\n" });
  const { work } = repos;
  sh(work, ["switch", "-q", "-c", BRANCH]);
  const trustedHead = commit(work, branch ?? { "src/value.txt": "branch\n" }, "branch change");
  sh(work, ["push", "-q", "origin", BRANCH]);
  sh(work, ["switch", "-q", "master"]);
  const masterChange = master ?? { "src/value.txt": "master\n" };
  const baseSha = commitWithAssets(work, masterChange, masterAssets ?? repos.second, "master change");
  sh(work, ["push", "-q", "origin", "master"]);
  sh(work, ["switch", "-q", BRANCH]);
  const pullRequest = {
    baseBranch: "master",
    baseSha,
    headBranch: BRANCH,
    headRepository: REPOSITORY,
    headSha: trustedHead,
    state: "OPEN",
  };
  return {
    ...repos,
    baseSha,
    git: createGitRunner(work),
    input: { defaultBranch: "master", pullRequest, repository: REPOSITORY, trustedHead },
    pullRequest,
    trustedHead,
  };
}

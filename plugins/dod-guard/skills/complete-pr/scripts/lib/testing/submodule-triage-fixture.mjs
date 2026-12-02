// A conflict triage scenario in a repository with an Assets submodule: the PBI
// branch leaves Assets alone, master moves it, and both sides change the same
// text file, so the triage runs its full flow over a submodule change.
import { divergeScenario } from "../conflict-triage.test-support.mjs";
import { commitWithAssets, createSubmoduleOrigin } from "./submodule-fixture.mjs";

// masterAssets defaults to the submodule's second commit; pass another SHA for
// a pointer git cannot check out.
export function createSubmoduleTriage({ base, branch, master, masterAssets } = {}) {
  const repos = createSubmoduleOrigin(base ?? { "src/value.txt": "one\n" });
  const masterChange = {
    assets: masterAssets ?? repos.second,
    files: master ?? { "src/value.txt": "master\n" },
    message: "master change",
  };
  const diverged = divergeScenario(repos.work, branch ?? { "src/value.txt": "branch\n" }, () =>
    commitWithAssets(repos.work, masterChange),
  );
  return { ...repos, ...diverged };
}

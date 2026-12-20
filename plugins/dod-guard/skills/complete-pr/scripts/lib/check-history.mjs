import { readCommitStatuses, readExactHeadCheckRuns } from "./commit-check-reads.mjs";
import { ghJson, readNamed } from "./gh-runner.mjs";

// ASSUMPTION: the newest commits before a pull request's base are enough to show whether a check was
// already running in the repository. Only that window is read, because a check that ran earlier than that
// and then stopped is not one a later pull request was expected to carry.
const HISTORY_COMMITS = 20;

function readHistory(repository, baseSha, commandRunner) {
  const endpoint = `repos/${repository}/commits?sha=${baseSha}&per_page=${HISTORY_COMMITS}`;
  const { data } = readNamed("commit history", endpoint, () => ghJson(["api", endpoint], [0], commandRunner));
  if (!Array.isArray(data)) {
    return [];
  }
  return data.map((commit) => commit?.sha).filter(Boolean);
}

function namesOn(repository, sha, commandRunner) {
  const runs = readExactHeadCheckRuns(`repos/${repository}/commits/${sha}/check-runs?per_page=100`, commandRunner);
  const statuses = readCommitStatuses(repository, sha, commandRunner);
  return [...runs.map((run) => run.name), ...statuses.map((status) => status.context)];
}

// The subset of `names` that had a check run or commit status on the base branch's history up to baseSha,
// meaning the check already existed before the pull request merged. Stops once every name has shown up.
// With no baseSha there is no evidence either way, so every name counts as already running.
function checksRunBefore(repository, { baseSha, names }, commandRunner) {
  if (!baseSha) {
    return new Set(names);
  }
  const wanted = new Set(names);
  const found = new Set();
  for (const sha of readHistory(repository, baseSha, commandRunner)) {
    for (const name of namesOn(repository, sha, commandRunner)) {
      if (wanted.has(name)) {
        found.add(name);
      }
    }
    if (found.size === wanted.size) {
      break;
    }
  }
  return found;
}

export { checksRunBefore };

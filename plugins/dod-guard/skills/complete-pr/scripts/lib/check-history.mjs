import { readCommitStatuses, readExactHeadCheckRuns } from "./commit-check-reads.mjs";
import { ghJson, readNamed } from "./gh-runner.mjs";

// ASSUMPTION: the newest commits before a pull request's base are enough to show whether a check was
// already running in the repository. Only that window is read, because a check that ran earlier than that
// and then stopped is not one a later pull request was expected to carry.
const HISTORY_COMMITS = 20;

// ASSUMPTION: a snapshot already makes a few hundred reads in a row and one failed read fails all of it, so
// the history scan may add at most this many gh reads to one snapshot. A commit costs two reads and a
// commit list one. When the budget runs out, the names still unseen count as already running, so the check
// stays MISSING and the delivery is held, never accepted on a scan that did not finish.
const HISTORY_READ_BUDGET = 120;

// One history per snapshot: it remembers every commit list and every commit's check names, so pull requests
// whose windows overlap read each commit once, and it counts the reads all of them share.
function createCheckHistory(readBudget = HISTORY_READ_BUDGET) {
  return { commitLists: new Map(), commitNames: new Map(), readsLeft: readBudget };
}

function spend(history, reads) {
  if (history.readsLeft < reads) {
    return false;
  }
  history.readsLeft -= reads;
  return true;
}

function shasOf(data) {
  if (!Array.isArray(data)) {
    return [];
  }
  return data.map((commit) => commit?.sha).filter(Boolean);
}

function readHistory(repository, baseSha, { history, commandRunner }) {
  const endpoint = `repos/${repository}/commits?sha=${baseSha}&per_page=${HISTORY_COMMITS}`;
  if (!history.commitLists.has(endpoint)) {
    if (!spend(history, 1)) {
      return null;
    }
    const { data } = readNamed("commit history", endpoint, () => ghJson(["api", endpoint], [0], commandRunner));
    history.commitLists.set(endpoint, shasOf(data));
  }
  return history.commitLists.get(endpoint);
}

// The check run and status names on one commit, or null once the shared read budget cannot pay for them.
function namesOn(repository, sha, { history, commandRunner }) {
  if (!history.commitNames.has(sha)) {
    if (!spend(history, 2)) {
      return null;
    }
    const runs = readExactHeadCheckRuns(`repos/${repository}/commits/${sha}/check-runs?per_page=100`, commandRunner);
    const statuses = readCommitStatuses(repository, sha, commandRunner);
    history.commitNames.set(sha, [...runs.map((run) => run.name), ...statuses.map((status) => status.context)]);
  }
  return history.commitNames.get(sha);
}

// Every check name that had a run or commit status on the base branch's history up to baseSha, meaning the
// check already existed before the pull request merged. Stops once every wanted name has shown up. With no
// baseSha, or once the shared read budget is spent, there is no evidence either way, so every wanted name
// not yet seen counts as already running.
function checksRunBefore(repository, { baseSha, names, history = createCheckHistory() }, commandRunner) {
  if (!baseSha) {
    return new Set(names);
  }
  const reads = { history, commandRunner };
  const found = new Set();
  const shas = readHistory(repository, baseSha, reads);
  if (shas === null) {
    return new Set(names);
  }
  for (const sha of shas) {
    const seen = namesOn(repository, sha, reads);
    if (seen === null) {
      return new Set([...found, ...names]);
    }
    for (const name of seen) {
      found.add(name);
    }
    if (names.every((name) => found.has(name))) {
      break;
    }
  }
  return found;
}

export { checksRunBefore, createCheckHistory };

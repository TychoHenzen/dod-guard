// The one git read behind resume-state.mjs: the subjects of the commits that hold an issue branch's work.
// biome-ignore lint/correctness/noNodejsModules: This reader drives the local Git CLI from Node.js.
import { spawnSync } from "node:child_process";
import { isRestartSubject } from "./restart-subject.mjs";

const MAX_BUFFER = 67_108_864; // 64 MB, the largest commit list read

// The commits reachable from the first revision and from none of the `^` ones, children before their parents.
function commitsOf(root, revisions) {
  const args = ["log", "-z", "--topo-order", "--format=%H %s", "--end-of-options", ...revisions, "--"];
  const result = spawnSync("git", ["-C", root, ...args], {
    encoding: "utf8",
    windowsHide: true,
    maxBuffer: MAX_BUFFER,
  });
  if (result.error || result.status !== 0) {
    const detail = result.error?.message ?? (result.stderr.trim() || `exit ${result.status}`);
    throw new Error(`git ${args.join(" ")} failed: ${detail}`);
  }
  return result.stdout
    .split("\0")
    .filter((record) => record !== "")
    .map((record) => {
      // A hash holds no space, so the first one ends it.
      const gap = record.indexOf(" ");
      return { hash: record.slice(0, gap), subject: record.slice(gap + 1) };
    });
}

// The subjects of the branch's commits since it left origin/<default>, newest first. A restart commit takes the
// default branch's tree, so a commit before the newest restart holds no work on the branch, though history keeps it.
// Topological order lists each restart before every earlier restart in its history, so the first one found is newest.
function branchSubjects({ root, defaultBranch, tip }) {
  const since = [tip, `^origin/${defaultBranch}`];
  const commits = commitsOf(root, since);
  const restart = commits.find(({ subject }) => isRestartSubject(subject));
  if (restart === undefined) {
    return commits.map(({ subject }) => subject);
  }
  return commitsOf(root, [...since, `^${restart.hash}`]).map(({ subject }) => subject);
}

export { branchSubjects };

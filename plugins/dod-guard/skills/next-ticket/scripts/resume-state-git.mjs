// The one git read behind resume-state.mjs: the files an issue branch changed since it left the default branch.
// biome-ignore lint/correctness/noNodejsModules: This reader drives the local Git CLI from Node.js.
import { spawnSync } from "node:child_process";

const MAX_BUFFER = 67_108_864; // 64 MB, the largest file list read

// The diff runs from the merge base of origin/<default> and the tip, so a file only the default branch changed is not
// the branch's, and a restart commit, which takes the default branch's tree, leaves none of the superseded files.
// No renames, so a move lists both of its paths, as a plan's File lines name both.
function changedFiles({ root, defaultBranch, tip }) {
  const range = `origin/${defaultBranch}...${tip}`;
  const args = ["diff", "--name-only", "--no-renames", "-z", "--end-of-options", range, "--"];
  const result = spawnSync("git", ["-C", root, ...args], {
    encoding: "utf8",
    windowsHide: true,
    maxBuffer: MAX_BUFFER,
  });
  if (result.error || result.status !== 0) {
    const detail = result.error?.message ?? (result.stderr.trim() || `exit ${result.status}`);
    throw new Error(`git ${args.join(" ")} failed: ${detail}`);
  }
  return result.stdout.split("\0").filter((file) => file !== "");
}

export { changedFiles };

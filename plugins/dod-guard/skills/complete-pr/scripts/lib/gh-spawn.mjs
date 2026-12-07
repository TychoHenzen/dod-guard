// Starting the GitHub CLI once. gh-runner.mjs builds complete-pr's JSON reads on runGh, and the closure
// snapshot's conditional reads (snapshot-conditional.mjs) use spawnGh and acceptedResult apart, because a
// 304 Not Modified exits 1 the way a failure does.
// biome-ignore lint/correctness/noNodejsModules: This adapter invokes the local GitHub CLI from Node.
import { spawnSync } from "node:child_process";

// One REST page of Project items reaches about 3.5 MB on the live Project, far past Node's 1 MiB default.
const GH_OUTPUT_MAX_BUFFER = 64 * 1024 * 1024;

// Starts gh once and answers whatever it exited with; only a gh that could not start throws.
export function spawnGh(args, spawn = spawnSync) {
  const result = spawn("gh", args, { encoding: "utf8", windowsHide: true, maxBuffer: GH_OUTPUT_MAX_BUFFER });
  if (result.error) {
    throw result.error;
  }
  return result;
}

// A result whose exit the caller cannot read fails with gh's own text. An injected runner may leave
// stderr or stdout out, so neither is required.
export function acceptedResult(result, acceptedExitCodes) {
  if (!acceptedExitCodes.includes(result.status)) {
    throw new Error(result.stderr?.trim() || result.stdout?.trim() || `gh exited with ${result.status}`);
  }
  return result;
}

export function runGh(args, acceptedExitCodes = [0], spawn = spawnSync) {
  return acceptedResult(spawnGh(args, spawn), acceptedExitCodes);
}

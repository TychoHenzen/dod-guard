import { spawnSync } from "node:child_process";

function runGit(args, acceptedExitCodes = [0]) {
  const result = spawnSync("git", args, { encoding: "utf8", windowsHide: true });
  if (result.error) {
    throw result.error;
  }
  if (!acceptedExitCodes.includes(result.status)) {
    const detail = result.stderr.trim() || result.stdout.trim() || `git exited with ${result.status}`;
    throw new Error(detail);
  }
  return result;
}

// Null when the command succeeds, otherwise the error's message.
function tryGit(runner, args) {
  try {
    runner(args, [0]);
    return null;
  } catch (error) {
    return error.message;
  }
}

// Git answers a missing ref with exit status 1, so only a real failure throws.
function refExists(runner, ref) {
  return runner(["show-ref", "--verify", "--quiet", ref], [0, 1]).status === 0;
}

export { refExists, runGit, tryGit };

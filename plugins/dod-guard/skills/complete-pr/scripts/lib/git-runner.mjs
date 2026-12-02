// biome-ignore lint/correctness/noNodejsModules: This adapter invokes the local Git CLI from Node.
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

export { runGit, tryGit };

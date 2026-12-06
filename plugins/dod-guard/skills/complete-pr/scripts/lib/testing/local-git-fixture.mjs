// A scripted git runner for the LocalGit and default-switch tests.
import { SUBMODULE_UPDATE } from "../submodule-sync.mjs";

const TARGET_BRANCH = "codex/24-complete-pr";
const CURRENT_ROOT = "C:/repo";

function command(args) {
  return args.join("\u0000");
}

function result(stdout = "", status = 0) {
  return { status, stderr: "", stdout };
}

function takeResponse(responses, key) {
  const values = responses.get(key);
  if (!values) {
    throw new Error(`Unexpected Git command: ${key.replaceAll("\u0000", " ")}`);
  }
  if (values.length > 1) {
    return values.shift();
  }
  return values[0];
}

function createGitFixture(entries) {
  const responses = new Map(entries.map(([args, values]) => [command(args), [...values]]));
  const calls = [];
  return {
    calls,
    runner(args) {
      calls.push(args);
      const response = takeResponse(responses, command(args));
      if (response instanceof Error) {
        throw response;
      }
      return response;
    },
  };
}

// The commands that read whether the current checkout holds local changes.
function dirtyCheckEntries(status) {
  return [
    [["rev-parse", "--show-toplevel"], [result(`${CURRENT_ROOT}\n`)]],
    [["-C", CURRENT_ROOT, "status", "--porcelain"], [status]],
  ];
}

// The commands that precede any cleanup of the branch the checkout is on.
function currentBranchEntries(status = result(), branchExists = [result()]) {
  return [
    [["branch", "--show-current"], [result(`${TARGET_BRANCH}\n`)]],
    [["show-ref", "--verify", "--quiet", `refs/heads/${TARGET_BRANCH}`], branchExists],
    ...dirtyCheckEntries(status),
  ];
}

// The commands that settle a checkout of the default branch before any cleanup.
function defaultBranchEntries(status = result()) {
  return [[["branch", "--show-current"], [result("master\n")]], ...dirtyCheckEntries(status)];
}

// The submodule update every move of the checkout ends with.
function submoduleUpdateEntry(response = result()) {
  return [[...SUBMODULE_UPDATE], [response]];
}

// The commands that move a clean current checkout to the fast-forwarded master,
// ending with the submodule update and its given response.
function fastForwardEntries(submoduleResponse = result()) {
  return [
    [["fetch", "--no-tags", "origin", "master"], [result()]],
    [["merge-base", "--is-ancestor", "master", "origin/master"], [result()]],
    [["switch", "master"], [result()]],
    [["merge", "--ff-only", "origin/master"], [result()]],
    submoduleUpdateEntry(submoduleResponse),
  ];
}

function hasWorktreeCommand(calls) {
  return calls.some((args) => args.includes("worktree"));
}

export {
  createGitFixture,
  currentBranchEntries,
  defaultBranchEntries,
  fastForwardEntries,
  hasWorktreeCommand,
  result,
  submoduleUpdateEntry,
  TARGET_BRANCH,
};

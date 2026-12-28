import { spawnSync } from "node:child_process";
import { SUBMODULE_UPDATE } from "./submodule-sync.mjs";

// The triage may run only these git subcommands. Reset, stash, path checkout,
// rebase, and a forced push are outside its authority, so the runner refuses
// them before git starts. Its one submodule command moves submodules to the
// commits the index records after the merge and after its abort.
export const TRIAGE_GIT_SUBCOMMANDS = Object.freeze([
  "cat-file",
  "commit",
  "diff",
  "ls-files",
  "ls-remote",
  "merge",
  "push",
  "restore",
  "rev-list",
  "rev-parse",
  "status",
  "submodule",
]);

export const SHA = /^[0-9a-f]{40}$/;
const PUSH_REFSPEC = /^[0-9a-f]{40}:refs\/heads\/[^+:\s]+$/;
const FORBIDDEN_ARGUMENTS = new Set([
  "--force",
  "-f",
  "--force-with-lease",
  "--force-if-includes",
  "--mirror",
  "--delete",
  "--hard",
  "--no-verify",
]);

const LITERAL_PREFIX = ":(literal)";

function isLiteralFilePath(value = "") {
  if (!value.startsWith(LITERAL_PREFIX)) return false;
  const path = value.slice(LITERAL_PREFIX.length);
  return !/^[a-z]:/i.test(path) && path.split(/[\\/]/).every((part) => part !== "" && part !== "." && part !== "..");
}

const ALLOWED_FORMS = {
  commit: (rest) =>
    (rest.length === 2 && rest[0] === "-m") || (rest.length === 2 && rest[0] === "--amend" && rest[1] === "--no-edit"),
  merge: (rest) =>
    (rest.length === 3 && rest[0] === "--no-ff" && rest[1] === "--no-commit" && SHA.test(rest[2])) ||
    (rest.length === 1 && rest[0] === "--abort"),
  restore: ([flag, source, index, worktree, separator, path, ...extra]) =>
    flag === "--source" &&
    SHA.test(source ?? "") &&
    index === "--staged" &&
    worktree === "--worktree" &&
    separator === "--" &&
    isLiteralFilePath(path) &&
    extra.length === 0,
  push: (rest) => rest.length === 2 && !rest[0].startsWith("-") && PUSH_REFSPEC.test(rest[1]),
  submodule: (rest) =>
    rest.length === SUBMODULE_UPDATE.length - 1 && rest.every((argument, at) => argument === SUBMODULE_UPDATE[at + 1]),
};

export class TriageStop extends Error {
  constructor(code, reason, details = {}) {
    super(reason);
    this.name = "TriageStop";
    this.code = code;
    this.details = details;
  }

  toJSON() {
    return { stop: this.code, reason: this.message, ...this.details };
  }
}

function isAllowedForm(subcommand, rest) {
  if (!TRIAGE_GIT_SUBCOMMANDS.includes(subcommand)) {
    return false;
  }
  const form = ALLOWED_FORMS[subcommand];
  return form ? form(rest) : !rest.some((argument) => FORBIDDEN_ARGUMENTS.has(argument));
}

export function assertAllowedGitCommand(args) {
  const [subcommand, ...rest] = args;
  if (!isAllowedForm(subcommand, rest)) {
    throw new TriageStop("forbidden_git_command", "The triage may not run this git command.", { args });
  }
}

export function createGitRunner(cwd) {
  return (args, acceptedExitCodes = [0]) => {
    assertAllowedGitCommand(args);
    const result = spawnSync("git", args, { cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, windowsHide: true });
    if (result.error) {
      throw result.error;
    }
    if (!acceptedExitCodes.includes(result.status)) {
      throw new Error(result.stderr.trim() || result.stdout.trim() || `git exited with ${result.status}`);
    }
    return result;
  };
}

#!/usr/bin/env node
// Restarts a superseded issue branch from the default branch, for the `superseded` case of "Resume" in next-ticket.
//
// The restart commit holds origin/<default>'s tree and has two parents: the old branch tip and origin/<default>.
// The old tip keeps every superseded commit in history, and it makes the restart a fast-forward, so the push needs
// no force. origin/<default> makes the default branch an ancestor of the branch, so the merge base is its tip, the
// pull request lists only the work after the restart, and the draft stage does not read the branch as behind.
// A one-parent restart commit with the same tree leaves the merge base where the branch first began.
//
// Usage: node restart-branch.mjs --root=<dir> --issue=<n> --default=<branch> [--attribution=<line>]
// --root is the repository checkout, with the issue branch codex/<issue>-<slug> checked out and a clean tree; any
// other branch is refused. --attribution is a trailer line for the commit message. The command does not fetch and
// does not push.
// stdout is one JSON line. {outcome: "restarted", branch, previousTip, base, commit} on success, and
// {outcome: "restart-not-clean", remainder} when the restored tree differs from origin/<default>, in which case
// nothing is committed and the old tip's files are restored again, so the branch is left clean as it was given.
// Exit status: 0 restarted, 1 restart-not-clean, 2 usage error, wrong branch or failed git call.
// biome-ignore lint/correctness/noNodejsModules: This CLI drives the local Git CLI from Node.js.
import { spawnSync } from "node:child_process";
// biome-ignore lint/correctness/noNodejsModules: This CLI runs under Node.js.
import path from "node:path";
// biome-ignore lint/correctness/noNodejsModules: This CLI runs under Node.js.
import process from "node:process";
// biome-ignore lint/correctness/noNodejsModules: This CLI runs under Node.js.
import { fileURLToPath } from "node:url";
import { parseArgs } from "../../../lib/args.mjs";

const FLAGS = Object.freeze({ root: "dir", issue: "n", default: "branch", attribution: "line" });
const REQUIRED = Object.freeze(["root", "issue", "default"]);
const ISSUE_NUMBER = /^[1-9]\d*$/u;
const EXIT_CODES = Object.freeze({ restarted: 0, "restart-not-clean": 1 });
// The restart commit's subject for any issue and default branch. resume-state reads it to find where a restart began.
const RESTART_SUBJECT = /^chore: restart #\d+ from \S+ after a superseded design$/u;

const restartSubject = (issue, base) => `chore: restart #${issue} from ${base} after a superseded design`;
const isRestartSubject = (subject) => RESTART_SUBJECT.test(subject);

class RestartError extends Error {}

function git(root, args, accepted = [0]) {
  const result = spawnSync("git", ["-C", root, ...args], { encoding: "utf8", windowsHide: true });
  if (result.error || !accepted.includes(result.status)) {
    const detail = result.error?.message ?? (result.stderr.trim() || `exit ${result.status}`);
    throw new RestartError(`git ${args.join(" ")} failed: ${detail}`);
  }
  return result;
}

const read = (root, args) => git(root, args).stdout.trim();

function optionsOf(argv) {
  const options = parseArgs(argv);
  if (options === null) {
    throw new RestartError("options must be --name=value flags");
  }
  const unknown = Object.keys(options).find((name) => !Object.hasOwn(FLAGS, name));
  if (unknown) {
    throw new RestartError(`unknown option --${unknown}`);
  }
  for (const [name, placeholder] of Object.entries(FLAGS)) {
    // No flag here is a switch, and parseArgs reads a bare flag as "true", so a bare flag has lost its value.
    if (options[name] === "true") {
      throw new RestartError(`--${name}=<${placeholder}> needs a value`);
    }
    if (REQUIRED.includes(name) && !options[name]) {
      throw new RestartError(`--${name}=<${placeholder}> is required`);
    }
  }
  if (!ISSUE_NUMBER.test(options.issue)) {
    throw new RestartError("--issue must be an issue number");
  }
  return options;
}

const restoreFrom = (root, source) => git(root, ["restore", `--source=${source}`, "--staged", "--worktree", "--", "."]);

// The restore leaves the index and the working tree equal to the default branch, or the restart stops.
function restoredDifference(root, { upstream, base }) {
  restoreFrom(root, upstream);
  const treeDiffers = git(root, ["diff", "--quiet", upstream], [0, 1]).status !== 0;
  const indexDiffers = read(root, ["write-tree"]) !== read(root, ["rev-parse", `${upstream}^{tree}`]);
  if (treeDiffers || indexDiffers) {
    return `the restored tree differs from origin/${base} (${upstream})`;
  }
  return null;
}

function restart({ root, issue, default: base, attribution }) {
  const upstream = read(root, ["rev-parse", "--verify", "--end-of-options", `origin/${base}^{commit}`]);
  const branch = read(root, ["branch", "--show-current"]);
  if (branch === "") {
    throw new RestartError("HEAD is detached; check out the issue branch first");
  }
  const prefix = `codex/${issue}-`;
  if (!branch.startsWith(prefix) || branch.length === prefix.length) {
    throw new RestartError(`the checked-out branch ${branch} is not the issue branch ${prefix}<slug>`);
  }
  if (read(root, ["status", "--porcelain"]) !== "") {
    throw new RestartError("the working tree is not clean; restart only a clean branch");
  }
  const previousTip = read(root, ["rev-parse", "--verify", "HEAD"]);
  const difference = restoredDifference(root, { upstream, base });
  if (difference !== null) {
    // The tree was clean before the restore, so restoring the old tip over the same paths loses nothing.
    restoreFrom(root, previousTip);
    return { outcome: "restart-not-clean", remainder: [difference] };
  }
  const title = restartSubject(issue, base);
  const message = [title, attribution].filter(Boolean).flatMap((paragraph) => ["-m", paragraph]);
  const tree = read(root, ["rev-parse", `${upstream}^{tree}`]);
  const commit = read(root, ["commit-tree", tree, "-p", previousTip, "-p", upstream, ...message]);
  // The index and the working tree already hold the new tree, so only the branch moves. The old value makes it a
  // compare-and-swap, and the old tip is the commit's first parent, so the move is a fast-forward.
  git(root, ["update-ref", "-m", title, "HEAD", commit, previousTip]);
  return { outcome: "restarted", branch, previousTip, base: upstream, commit };
}

function main(argv) {
  let result;
  try {
    result = restart(optionsOf(argv));
  } catch (error) {
    if (!(error instanceof RestartError)) {
      throw error;
    }
    process.stderr.write(`${error.message}\n`);
    return 2;
  }
  process.stdout.write(`${JSON.stringify(result)}\n`);
  return EXIT_CODES[result.outcome];
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}

export { isRestartSubject, main };

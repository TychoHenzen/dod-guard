#!/usr/bin/env node
// The check behind "Head moved by an update from the base branch" in complete-pr's SKILL.md, for a structured
// pull request whose head moved after its ## Preflight checkpoint. lib/base-merge-chain.mjs holds the judgement.
// biome-ignore lint/correctness/noNodejsModules: This shipped command runs in Node.
import { readFileSync } from "node:fs";
// biome-ignore lint/correctness/noNodejsModules: This shipped command runs in Node.
import process from "node:process";
// biome-ignore lint/correctness/noNodejsModules: This shipped command runs in Node.
import { pathToFileURL } from "node:url";
import { parseArgs } from "../../../lib/args.mjs";
import { readPreflightCheckpoint } from "../../../lib/preflight-checkpoint.mjs";
import { decodeText } from "../../../lib/read-text.mjs";
import { judgeBaseMergeChain } from "./lib/base-merge-chain.mjs";
import { ChainReadError, SHA } from "./lib/base-merge-git.mjs";
import { runGit } from "./lib/git-runner.mjs";

const USAGE = `usage: base-merge-chain.mjs --handoff-file=<path> --head-sha=<sha> --base-ref=<ref>
         [--repo-dir=<checkout>]

Reads the one commit every row of the handoff's ## Preflight checkpoint names, then walks
back from --head-sha to it in the local checkout, and prints one JSON object:

  base-merges  exit 0  Every commit after the checkpoint commit is a merge of it, or of an
                       earlier such merge, with a commit on --base-ref, and its files equal
                       git's own conflict-free merge of its two parents. merges lists each one.
  refused      exit 1  Anything else; reasons names the first commit that does not qualify.
  unmoved      exit 3  The checkpoint already names --head-sha.

Exit 2 is a usage error, an unreadable handoff, or a commit the checkout lacks: fetch the pull
request head and the base branch first. The check reads git and writes nothing.`;

const EXIT_CODES = { "base-merges": 0, refused: 1, unmoved: 3 };
const FLAGS = new Set(["base-ref", "handoff-file", "head-sha", "repo-dir"]);

// A flag given with no value parses as "true", which names no file or ref.
function hasValue(value) {
  return typeof value === "string" && value !== "" && value !== "true";
}

function isComplete(args) {
  const known = Object.keys(args).every((name) => FLAGS.has(name));
  return known && SHA.test(String(args["head-sha"])) && hasValue(args["base-ref"]) && hasValue(args["handoff-file"]);
}

function inputsFrom(argv) {
  const args = parseArgs(argv);
  if (!(args && isComplete(args))) {
    return null;
  }
  const { "base-ref": baseRef, "handoff-file": handoffFile, "head-sha": headSha, "repo-dir": repoDir = "." } = args;
  return { baseRef, handoffFile, headSha, repoDir };
}

// One commit for every row, or a refusal reason; a record the reader refuses is a read error.
function checkpointHeadOf(handoffFile) {
  const read = readPreflightCheckpoint(decodeText(readFileSync(handoffFile)));
  if (read.absent) {
    return { reason: "the handoff has no ## Preflight checkpoint, so it names no commit to start from" };
  }
  if (read.error) {
    throw new ChainReadError(read.error);
  }
  const heads = [...new Set(read.rows.map((row) => row?.headSha))];
  if (heads.length !== 1 || !SHA.test(heads[0] ?? "")) {
    return { reason: `the checkpoint rows name ${heads.length} commits, so no one commit to start from` };
  }
  return { sha: heads[0] };
}

function judge({ baseRef, handoffFile, headSha, repoDir }) {
  const checkpoint = checkpointHeadOf(handoffFile);
  if (checkpoint.reason) {
    return { outcome: "refused", reasons: [checkpoint.reason] };
  }
  const git = (args, accepted) => runGit(["-C", repoDir, ...args], accepted);
  return judgeBaseMergeChain(git, { baseRef, checkpointHead: checkpoint.sha, headSha });
}

function runCli(argv, { stdout = process.stdout, stderr = process.stderr } = {}) {
  const inputs = inputsFrom(argv);
  if (inputs === null) {
    stderr.write(`${USAGE}\n`);
    return 2;
  }
  try {
    const result = judge(inputs);
    stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return EXIT_CODES[result.outcome];
  } catch (error) {
    stderr.write(`base-merge-chain failed: ${error.message}\n`);
    return 2;
  }
}

const invoked = process.argv[1] && pathToFileURL(process.argv[1]).href;
if (import.meta.url === invoked) {
  process.exitCode = runCli(process.argv.slice(2));
}

export { runCli };

#!/usr/bin/env node
// Checks each task's newest accepted step plan against a ref, before next-ticket creates the branch.
//
// Usage: node plan-drift.mjs --comments-file=<comments.json> --author=<login> --root=<dir> --ref=<ref>
//
// stdout is one JSON line {outcome, remainder}, as handoff-proof.mjs prints. Exit status: 0 verified,
// 1 actionable remainder, 2 usage error or failed git call.
// biome-ignore lint/correctness/noNodejsModules: This CLI runs under Node.js.
import path from "node:path";
// biome-ignore lint/correctness/noNodejsModules: This CLI runs under Node.js.
import process from "node:process";
// biome-ignore lint/correctness/noNodejsModules: This CLI runs under Node.js.
import { fileURLToPath } from "node:url";
import { parseArgs } from "../../../lib/args.mjs";
import { acceptedPlans, latest, taskOf } from "../../../lib/step-plan-comments.mjs";
import { GitError, gitTree, lostSince } from "../../../lib/step-plan-git.mjs";
import { parseStepPlans } from "../../../lib/step-plan-parse.mjs";
import { driftRemainder } from "../../../lib/step-plan-proxy.mjs";
import { searchPlansIn } from "../../../lib/step-plan-search.mjs";
import { readCommentsFile, UsageError } from "./handoff-proof-cli.mjs";

const OPTIONS = Object.freeze({ "comments-file": "comments.json", author: "login", root: "dir", ref: "ref" });
const EXIT_CODES = Object.freeze({ verified: 0, "actionable remainder": 1 });

// An option given without a value parses as "true" or "". A ref that starts with "-" would reach git as a flag.
function requireValues(options) {
  for (const [name, placeholder] of Object.entries(OPTIONS)) {
    if (!options[name] || options[name] === "true") {
      throw new UsageError(`--${name}=<${placeholder}> is required`);
    }
  }
  if (options.ref.startsWith("-")) {
    throw new UsageError("--ref must be a ref name");
  }
}

function optionsOf(argv) {
  const options = parseArgs(argv);
  if (options === null) {
    throw new UsageError("options must be --name=value flags");
  }
  const unknown = Object.keys(options).find((name) => !Object.hasOwn(OPTIONS, name));
  if (unknown) {
    throw new UsageError(`unknown option --${unknown}`);
  }
  requireValues(options);
  return options;
}

function newestPlans(comments, login) {
  const tasks = Map.groupBy(acceptedPlans(comments, login), taskOf);
  if (tasks.size === 0) {
    throw new UsageError(`no accepted step plan comment by ${login} in --comments-file`);
  }
  return [...tasks.values()].map(latest);
}

// The parsed plan with the files the ref lost since the comment was posted, or null for a comment with no heading.
function planOf(comment, { root, ref }) {
  if (Number.isNaN(Date.parse(comment.created_at))) {
    throw new UsageError(`step plan comment ${comment.id} has no valid created_at`);
  }
  const [plan] = parseStepPlans(comment.body);
  if (plan === undefined) {
    return null;
  }
  return { ...plan, lost: lostSince({ root, ref, since: comment.created_at, files: plan.files }) };
}

const noHeading = (comment) => `step plan comment ${comment.id} has no '## Step plan: <task-id>' heading`;

function evaluate(argv) {
  const options = optionsOf(argv);
  const comments = newestPlans(readCommentsFile(options["comments-file"]), options.author);
  const plans = comments.map((comment) => planOf(comment, options));
  const unreadable = comments.filter((_comment, index) => plans[index] === null).map(noHeading);
  const searched = searchPlansIn(plans.filter(Boolean), gitTree(options.root, options.ref));
  const remainder = [...unreadable, ...driftRemainder(searched)];
  let outcome = "verified";
  if (remainder.length > 0) {
    outcome = "actionable remainder";
  }
  return { outcome, remainder };
}

const isExpected = (error) => [UsageError, RangeError, GitError].some((kind) => error instanceof kind);

function main(argv) {
  let result;
  try {
    result = evaluate(argv);
  } catch (error) {
    if (!isExpected(error)) {
      throw error;
    }
    result = { outcome: "usage error", remainder: [error.message] };
  }
  process.stdout.write(`${JSON.stringify(result)}\n`);
  return EXIT_CODES[result.outcome] ?? 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}

export { main };

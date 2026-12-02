#!/usr/bin/env node
// Checks the newest accepted step plan of each task the issue lists against a ref, before next-ticket creates the
// branch.
//
// Usage: node plan-drift.mjs --body-file=<issue-body.md> --comments-file=<comments.json> --author=<login>
//          --root=<dir> --ref=<ref>
//
// stdout is one JSON line {outcome, remainder}, as handoff-proof.mjs prints. Exit status: 0 verified,
// 1 actionable remainder, 2 usage error or failed git call.
// biome-ignore lint/correctness/noNodejsModules: This CLI runs under Node.js.
import path from "node:path";
// biome-ignore lint/correctness/noNodejsModules: This CLI runs under Node.js.
import process from "node:process";
// biome-ignore lint/correctness/noNodejsModules: This CLI runs under Node.js.
import { fileURLToPath } from "node:url";
import { markdownSection } from "../../../lib/acceptance-criteria.mjs";
import { parseArgs } from "../../../lib/args.mjs";
import { jsonRecord, subsections } from "../../../lib/record-readers.mjs";
import { acceptedPlans, headedBody, latest, taskOf } from "../../../lib/step-plan-comments.mjs";
import { GitError, gitTree, lostSince } from "../../../lib/step-plan-git.mjs";
import { parseStepPlans } from "../../../lib/step-plan-parse.mjs";
import { driftRemainder } from "../../../lib/step-plan-proxy.mjs";
import { searchPlansIn } from "../../../lib/step-plan-search.mjs";
import { readCommentsFile, readText, UsageError } from "./handoff-proof-cli.mjs";

const OPTIONS = Object.freeze({
  "body-file": "issue-body.md",
  "comments-file": "comments.json",
  author: "login",
  root: "dir",
  ref: "ref",
});
const EXIT_CODES = Object.freeze({ verified: 0, "actionable remainder": 1 });
// A PBI with no task list has one task (standards/project-workflow.md).
const SINGLE_TASK = Object.freeze(["task-1"]);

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

function taskIds(entries) {
  const ids = entries.map((entry) => entry?.id);
  if (!ids.every((id) => typeof id === "string" && id !== "")) {
    throw new UsageError("--body-file: task-list record has an entry with no id");
  }
  if (ids.length === 0) {
    return SINGLE_TASK;
  }
  return ids;
}

// The task ids of the body's task-list record.
function listedTasks(body) {
  const notes = markdownSection(body, "Implementation notes");
  if (subsections(notes, "task-list").length === 0) {
    return SINGLE_TASK;
  }
  const errors = [];
  const entries = jsonRecord(notes, "task-list", errors);
  if (entries === null) {
    throw new UsageError(`--body-file: ${errors.join("; ")}`);
  }
  return taskIds(entries);
}

// Each listed task with its newest accepted plan comment, undefined when it has none. A plan for a task the issue
// no longer lists is not read.
function newestPlans(comments, login, tasks) {
  const posted = Map.groupBy(acceptedPlans(comments, login), taskOf);
  return tasks.map((task) => ({ task, comment: latest(posted.get(task) ?? []) }));
}

// The parsed plan with the files the ref lost since the comment was posted.
function planOf(comment, { root, ref }) {
  if (Number.isNaN(Date.parse(comment.created_at))) {
    throw new UsageError(`step plan comment ${comment.id} has no valid created_at`);
  }
  const [plan] = parseStepPlans(headedBody(comment));
  return { ...plan, lost: lostSince({ root, ref, since: comment.created_at, files: plan.files }) };
}

const noPlan = (task) => `step plan ${task} has no accepted comment headed '## Step plan: ${task}'`;

function evaluate(argv) {
  const options = optionsOf(argv);
  const tasks = listedTasks(readText(options["body-file"], "body-file"));
  const newest = newestPlans(readCommentsFile(options["comments-file"]), options.author, tasks);
  const unplanned = newest.filter(({ comment }) => comment === undefined).map(({ task }) => noPlan(task));
  const plans = newest.flatMap(({ comment }) => comment ?? []).map((comment) => planOf(comment, options));
  const searched = searchPlansIn(plans, gitTree(options.root, options.ref));
  const remainder = [...unplanned, ...driftRemainder(searched)];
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

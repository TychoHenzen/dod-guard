#!/usr/bin/env node
import process from "node:process";
import { parseArgs } from "../../../lib/args.mjs";
import { readJsonFile } from "../../../lib/read-text.mjs";
import { normalizeGitHubReviewThreads } from "./lib/fix-support.mjs";
import { normalizeGitHubHierarchy } from "./lib/issue-hierarchy.mjs";
import { IssueShapeError } from "./lib/issue-shape.mjs";
import { pullRequestMergeState } from "./lib/merge-state.mjs";
import { redactSecrets } from "./lib/redact-secrets.mjs";

const SELECTION_SEPARATOR = /[\s,]+/;
const USAGE = [
  "Usage:",
  "  fix-support.mjs normalize-github-comments --input=<response.json> [--selected=<GH ids>]",
  "  fix-support.mjs normalize-github-hierarchy --input=<issue.json>",
  "  fix-support.mjs redact-context --input=<context.json>",
  "  fix-support.mjs merge-state --input=<pull.json>",
].join("\n");
const USAGE_EXIT = 3;

function exitWithUsage(...reasons) {
  process.stderr.write(`${[...reasons, USAGE].join("\n")}\n`);
  process.exit(USAGE_EXIT);
}

function selectedIds(value = "") {
  return value
    .split(SELECTION_SEPARATOR)
    .map((item) => item.trim())
    .filter(Boolean);
}

const COMMANDS = {
  "merge-state": (args) => pullRequestMergeState(readJsonFile(args.input)),
  "normalize-github-comments": (args) =>
    normalizeGitHubReviewThreads(readJsonFile(args.input), selectedIds(args.selected)),
  "normalize-github-hierarchy": (args) => normalizeGitHubHierarchy(readJsonFile(args.input)),
  "redact-context": (args) => redactSecrets(readJsonFile(args.input)),
};

const [command, ...rest] = process.argv.slice(2);
const options = parseArgs(rest);
if (!(options?.input && COMMANDS[command])) {
  exitWithUsage();
}
try {
  process.stdout.write(`${JSON.stringify(COMMANDS[command](options), null, 2)}\n`);
} catch (error) {
  if (!(error instanceof IssueShapeError)) {
    throw error;
  }
  exitWithUsage(error.message);
}

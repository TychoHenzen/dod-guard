#!/usr/bin/env node
import process from "node:process";
import { parseArgs } from "../../../lib/args.mjs";
import { readJsonFile } from "../../../lib/read-text.mjs";
import {
  IssueShapeError,
  normalizeGitHubHierarchy,
  normalizeGitHubReviewThreads,
  redactSecrets,
} from "./lib/fix-support.mjs";
import { pullRequestMergeState } from "./lib/merge-state.mjs";

const SELECTION_SEPARATOR = /[\s,]+/;
const USAGE = [
  "Usage:",
  "  fix-support.mjs normalize-github-comments --input=<response.json> [--selected=<GH ids>]",
  "  fix-support.mjs normalize-github-hierarchy --input=<issue.json>",
  "  fix-support.mjs redact-context --input=<context.json>",
  "  fix-support.mjs merge-state --input=<pull.json>",
].join("\n");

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
const args = parseArgs(rest);
if (!(args?.input && COMMANDS[command])) {
  process.stderr.write(`${USAGE}\n`);
  process.exit(3);
}
try {
  process.stdout.write(`${JSON.stringify(COMMANDS[command](args), null, 2)}\n`);
} catch (error) {
  if (!(error instanceof IssueShapeError)) {
    throw error;
  }
  process.stderr.write(`${error.message}\n${USAGE}\n`);
  process.exit(3);
}

// Refinement lists the open issues that already name a planned file or symbol, so it can defer to that
// owner instead of writing a competing scope.

import process from "node:process";
import { pathToFileURL } from "node:url";
import { parseArgs } from "../../../lib/args.mjs";
import { readTextFile } from "../../../lib/read-text.mjs";
import { errorMessage, ghJsonArrayPages, runGh } from "../../complete-pr/scripts/lib/gh-runner.mjs";

const USAGE = `usage: open-issue-owners.mjs --repository=<owner/name> --issue=<number> --terms-file=<path>
The terms file holds one planned path or symbol per line, as UTF-8 text.
Exit 0: no other open issue names a term. 1: candidates printed. 2: usage error, unreadable terms file or failed read.`;

const REPOSITORY = /^[\w.-]+\/[\w.-]+$/u;
const ISSUE_NUMBER = /^[1-9]\d*$/u;
const LINE_BREAK = /\r?\n/u;

// Issues cite a file from their own root and often with backslashes, so a path matches on its last two
// parts only. Two parts keep a common file name such as index.ts from matching every issue.
function searchNeedle(term) {
  const parts = term.trim().replaceAll("\\", "/").toLowerCase().split("/").filter(Boolean);
  return parts.slice(-2).join("/");
}

function readTerms(path) {
  return readTextFile(path)
    .split(LINE_BREAK)
    .map((line) => line.trim())
    .filter(Boolean);
}

// One list read instead of a search query per term: search lags behind a newly opened issue, and the
// REST issue list also returns pull requests, which cannot own a scope.
function readOpenIssues(repository, run = runGh) {
  const entries = ghJsonArrayPages(`repos/${repository}/issues?state=open&per_page=100`, run);
  return entries.filter((entry) => !("pull_request" in entry));
}

function scopeOwners({ issues, terms, issue }) {
  const needles = terms.map((term) => [term, searchNeedle(term)]);
  const owners = issues.flatMap((entry) => {
    const text = `${entry.title}\n${entry.body ?? ""}`.replaceAll("\\", "/").toLowerCase();
    const matched = needles.filter(([, needle]) => text.includes(needle)).map(([term]) => term);
    if (entry.number === issue || matched.length === 0) {
      return [];
    }
    return [{ number: entry.number, title: entry.title, url: entry.html_url, terms: matched }];
  });
  return owners.sort((a, b) => b.terms.length - a.terms.length || a.number - b.number);
}

function usageProblem(args) {
  if (args === null) {
    return "arguments must be flags only";
  }
  if (!REPOSITORY.test(args.repository ?? "")) {
    return "--repository must be owner/name";
  }
  if (!ISSUE_NUMBER.test(args.issue ?? "")) {
    return "--issue must be a positive issue number";
  }
  // A bare --terms-file parses as the string "true", which names no file.
  if ([undefined, "true"].includes(args["terms-file"])) {
    return "--terms-file is required";
  }
  return null;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const problem = usageProblem(args);
  if (problem) {
    process.stderr.write(`${problem}\n${USAGE}\n`);
    process.exitCode = 2;
    return;
  }
  const { repository } = args;
  const issue = Number(args.issue);
  try {
    const terms = readTerms(args["terms-file"]);
    if (terms.length === 0) {
      throw new Error("--terms-file names no term");
    }
    const issues = readOpenIssues(repository);
    const owners = scopeOwners({ issues, terms, issue });
    process.stdout.write(`${JSON.stringify({ repository, issue, searched: issues.length, terms, owners }, null, 2)}\n`);
    process.exitCode = owners.length > 0 ? 1 : 0;
  } catch (error) {
    process.stderr.write(`${errorMessage(error)}\n`);
    process.exitCode = 2;
  }
}

const invoked = process.argv[1] && pathToFileURL(process.argv[1]).href;
if (import.meta.url === invoked) {
  main();
}

export { readOpenIssues, readTerms, scopeOwners, searchNeedle };

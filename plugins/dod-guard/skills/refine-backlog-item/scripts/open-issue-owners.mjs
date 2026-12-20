// Refinement lists the open issues that already name a planned file or symbol, so it can defer to that
// owner instead of writing a competing scope.

import process from "node:process";
import { pathToFileURL } from "node:url";
import { parseArgs } from "../../../lib/args.mjs";
import { errorMessage, ghJsonArrayPages, runGh } from "../../complete-pr/scripts/lib/gh-runner.mjs";
import { normalizePath, readTerms, termMatchers } from "./owner-terms.mjs";
import { readRepositoryFiles } from "./repository-files.mjs";

const USAGE = `usage: open-issue-owners.mjs --repository=<owner/name> --issue=<number> --terms-file=<path>
Run it from the checkout: it lists the files there to tell a distinctive file name from a common one.
The terms file holds one planned path or symbol per line, as UTF-8 text.
Exit 0: no other open issue names a term. 1: candidates printed. 2: usage error, unreadable terms file or failed read.`;

const REPOSITORY = /^[\w.-]+\/[\w.-]+$/u;
const ISSUE_NUMBER = /^[1-9]\d*$/u;

// One list read instead of a search query per term: search lags behind a newly opened issue, and the
// REST issue list also returns pull requests, which cannot own a scope.
function readOpenIssues(repository, run = runGh) {
  const entries = ghJsonArrayPages(`repos/${repository}/issues?state=open&per_page=100`, run);
  return entries.filter((entry) => !("pull_request" in entry));
}

function scopeOwners({ issues, terms, issue, files }) {
  const matchers = termMatchers(terms, files);
  const owners = issues.flatMap((entry) => {
    const text = normalizePath(`${entry.title}\n${entry.body ?? ""}`);
    const matched = matchers.filter(({ matches }) => matches(text)).map(({ term }) => term);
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

// Reports a flag problem itself and returns null, so main stops before any read.
function readOptions(argv) {
  const args = parseArgs(argv);
  const problem = usageProblem(args);
  if (problem) {
    process.stderr.write(`${problem}\n${USAGE}\n`);
    process.exitCode = 2;
    return null;
  }
  return { repository: args.repository, issue: Number(args.issue), termsFile: args["terms-file"] };
}

// The whole read-and-search of the command, with the file and issue reads injected so a test can run it without
// git or GitHub. Returns the text the command prints and its exit code, and throws what a failed read throws.
function searchOwners(
  { repository, issue, termsFile },
  { readFiles = readRepositoryFiles, readIssues = readOpenIssues } = {},
) {
  const terms = readTerms(termsFile);
  if (terms.length === 0) {
    throw new Error("--terms-file names no term");
  }
  const files = readFiles();
  const issues = readIssues(repository);
  const owners = scopeOwners({ issues, terms, issue, files });
  const report = { repository, issue, searched: issues.length, terms, owners };
  return { output: `${JSON.stringify(report, null, 2)}\n`, exitCode: Number(owners.length > 0) };
}

function main() {
  const options = readOptions(process.argv.slice(2));
  if (options === null) {
    return;
  }
  try {
    const { output, exitCode } = searchOwners(options);
    process.stdout.write(output);
    process.exitCode = exitCode;
  } catch (error) {
    process.stderr.write(`${errorMessage(error)}\n`);
    process.exitCode = 2;
  }
}

const invoked = process.argv[1] && pathToFileURL(process.argv[1]).href;
if (import.meta.url === invoked) {
  main();
}

export { searchNeedle } from "./owner-terms.mjs";
export { readOpenIssues, readTerms, scopeOwners, searchOwners };

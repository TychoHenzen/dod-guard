// Refinement lists the open issues that already name a planned file or symbol, so it can defer to that
// owner instead of writing a competing scope.

import { spawnSync } from "node:child_process";
import process from "node:process";
import { pathToFileURL } from "node:url";
import { parseArgs } from "../../../lib/args.mjs";
import { readTextFile } from "../../../lib/read-text.mjs";
import { errorMessage, ghJsonArrayPages, runGh } from "../../complete-pr/scripts/lib/gh-runner.mjs";

const USAGE = `usage: open-issue-owners.mjs --repository=<owner/name> --issue=<number> --terms-file=<path>
Run it from the checkout: it lists the files there to tell a distinctive file name from a common one.
The terms file holds one planned path or symbol per line, as UTF-8 text.
Exit 0: no other open issue names a term. 1: candidates printed. 2: usage error, unreadable terms file or failed read.`;

const REPOSITORY = /^[\w.-]+\/[\w.-]+$/u;
const ISSUE_NUMBER = /^[1-9]\d*$/u;
const LINE_BREAK = /\r?\n/u;
const FILE_EXTENSION = /\.\w+$/u;
const REGEXP_SYNTAX = /[.*+?^${}()|[\]\\]/gu;
const MAX_LISTING_BYTES = 268_435_456; // 256 MB, far above any repository's file listing

function normalizePath(text) {
  return text.trim().replaceAll("\\", "/").toLowerCase();
}

// Issues cite a file from their own root and often with backslashes, so a path matches on its last two
// parts only. Two parts keep a common file name such as index.ts from matching every issue.
function searchNeedle(term) {
  return normalizePath(term).split("/").filter(Boolean).slice(-2).join("/");
}

// The files of the checkout that Git tracks or would track, so a planned file that is not committed yet counts
// as existing. A failed listing throws: a search that cannot tell a distinctive name from a common one would
// report no owner for a file that has one.
function readRepositoryFiles(root = process.cwd(), run = spawnSync) {
  const args = ["-C", root, "ls-files", "-z", "--cached", "--others", "--exclude-standard"];
  const result = run("git", args, { encoding: "utf8", maxBuffer: MAX_LISTING_BYTES });
  if (result.error || result.status !== 0) {
    throw new Error(`git ls-files failed in ${root}: ${(result.error?.message ?? result.stderr).trim()}`);
  }
  return result.stdout.split("\0").filter(Boolean);
}

function fileNameIndex(files) {
  const index = new Map();
  for (const file of files) {
    const path = normalizePath(file);
    const name = path.slice(path.lastIndexOf("/") + 1);
    index.set(name, [...(index.get(name) ?? []), path]);
  }
  return index;
}

// A planned path is often shorter than the tracked one (relative to a subfolder) or longer (absolute), so
// two paths name one file when either ends with the other at a folder boundary.
function sameFile(a, b) {
  return a === b || a.endsWith(`/${b}`) || b.endsWith(`/${a}`);
}

// The pattern that finds a term's file name written without a folder, or null when the name cannot stand for
// the term. It stands for it when no other file has that name, so refinement still finds an issue that
// cites handoff-evidence-problems.mjs alone, while index.ts, which many files share, stays out.
// ASSUMPTION: a name without an extension is not searched alone, because a bare word such as Makefile or
// lib would match a sentence, and a path without a trailing file name is a folder.
// The text before the name must not be a path character, so another folder's copy and old-name.mjs are other
// files, and the text after it must not continue the name, so name.mjs.bak is another file.
function bareNamePattern(term, index) {
  if (index === null) {
    return null;
  }
  const path = normalizePath(term);
  const name = path.slice(path.lastIndexOf("/") + 1);
  const namesFileInFolder = path.includes("/") && FILE_EXTENSION.test(name);
  if (!namesFileInFolder) {
    return null;
  }
  const sharedBy = (index.get(name) ?? []).filter((file) => !sameFile(file, path));
  if (sharedBy.length > 0) {
    return null;
  }
  return new RegExp(`(?<![\\w./-])${name.replaceAll(REGEXP_SYNTAX, "\\$&")}(?![\\w-]|\\.\\w)`, "u");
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

// files lists the checkout's files. Without it no bare file name can be told from a common one, so none is
// searched alone.
function scopeOwners({ issues, terms, issue, files = null }) {
  const index = files && fileNameIndex(files);
  const needles = terms.map((term) => ({ term, needle: searchNeedle(term), bare: bareNamePattern(term, index) }));
  const owners = issues.flatMap((entry) => {
    const text = normalizePath(`${entry.title}\n${entry.body ?? ""}`);
    const matched = needles
      .filter(({ needle, bare }) => text.includes(needle) || bare?.test(text))
      .map(({ term }) => term);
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
    const files = readRepositoryFiles();
    const issues = readOpenIssues(repository);
    const owners = scopeOwners({ issues, terms, issue, files });
    process.stdout.write(`${JSON.stringify({ repository, issue, searched: issues.length, terms, owners }, null, 2)}\n`);
    process.exitCode = Number(owners.length > 0);
  } catch (error) {
    process.stderr.write(`${errorMessage(error)}\n`);
    process.exitCode = 2;
  }
}

const invoked = process.argv[1] && pathToFileURL(process.argv[1]).href;
if (import.meta.url === invoked) {
  main();
}

export { readOpenIssues, readRepositoryFiles, readTerms, scopeOwners, searchNeedle };

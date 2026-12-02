// What the step plan checks read about one ref comes from git objects only; the working tree never changes the answer.
// biome-ignore lint/correctness/noNodejsModules: the step plan search reads a ref through git
import { spawnSync } from "node:child_process";
// biome-ignore lint/correctness/noNodejsModules: scopes are normalized with the same path rules as the checkout walk
import path from "node:path";

class GitError extends Error {}

// step-plan-walk.mjs skips the same names, and the test pins that both trees read the same files.
const SKIPPED = new Set([".git", "node_modules", "dist", ".quality", "coverage"]);
const MAX_BUFFER = 268_435_456; // 256 MB, the largest listing or blob batch read
const ENTRY = /^(\d+) (\w+) \w+\t([\s\S]+)$/u;
const TRAILING_SLASHES = /(.)\/+$/u;
const MILLISECONDS = /\.\d+Z$/u;
const NAME_SEPARATORS = /[\0\n]/u;
const SYMLINK_MODE = "120000";
// First-parent, so a merged branch counts on the day it reached the default branch, and no renames, so a move
// reports its old path as removed.
const REMOVALS = ["log", "--first-parent", "-m", "--no-renames", "--diff-filter=D", "--name-only", "-z", "--format="];

function runGit(root, args, input) {
  const result = spawnSync("git", ["-C", root, ...args], { input, maxBuffer: MAX_BUFFER });
  if (result.error || result.status !== 0) {
    const message = (result.error?.message ?? result.stderr.toString()).trim();
    throw new GitError(`git ${args.join(" ")} failed: ${message}`);
  }
  return result.stdout;
}

function resolveCommit(root, ref) {
  return runGit(root, ["rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`])
    .toString()
    .trim();
}

// The listing ends with a separator, so its last record is empty and matches nothing.
function treeEntry(record) {
  const match = ENTRY.exec(record);
  if (match === null) {
    return [];
  }
  return [{ mode: match[1], type: match[2], file: match[3] }];
}

function treeEntries(root, commit) {
  const records = runGit(root, ["ls-tree", "-r", "-z", commit]).toString().split("\0");
  return records.flatMap(treeEntry).filter((entry) => entry.type === "blob");
}

function scopeOf(raw) {
  return path.posix.normalize(raw.replaceAll("\\", "/")).replace(TRAILING_SLASHES, "$1");
}

function leavesRoot(scope) {
  return scope === ".." || scope.startsWith("../") || path.posix.isAbsolute(scope) || path.win32.isAbsolute(scope);
}

function inScope(file, scope) {
  return scope === "." || file === scope || file.startsWith(`${scope}/`);
}

function belowScope(file, scope) {
  if (scope === ".") {
    return file;
  }
  return file.slice(scope.length + 1);
}

// Only the part below the scope counts, so a scope that names a skipped directory is still searched.
function skippedBelow(file, scope) {
  return belowScope(file, scope)
    .split("/")
    .some((segment) => SKIPPED.has(segment));
}

function entryProblem({ mode, file }) {
  if (mode === SYMLINK_MODE) {
    return `${file} is a symlink and was not searched`;
  }
  // The batch read takes one object name per line, so such a name cannot be asked for.
  if (file.includes("\n")) {
    return `${file} has a line break in its name and was not searched`;
  }
  return "";
}

// One record of the batch output is a header "<oid> <type> <size>", the blob's bytes, and a line break.
function batchRecord(output, offset) {
  const end = output.indexOf("\n", offset);
  const header = output.toString("utf8", offset, end);
  if (header.endsWith(" missing")) {
    throw new GitError(`git cat-file --batch failed: ${header}`);
  }
  const start = end + 1;
  const size = Number(header.slice(header.lastIndexOf(" ") + 1));
  return { text: output.toString("utf8", start, start + size), next: start + size + 1 };
}

function parseBatch(output, files) {
  const texts = new Map();
  let offset = 0;
  for (const file of files) {
    const record = batchRecord(output, offset);
    texts.set(file, record.text);
    offset = record.next;
  }
  return texts;
}

// ASSUMPTION: root is the repository's top level, because git resolves <commit>:<file> from there.
function objectNames(commit, files) {
  return files.map((file) => `${commit}:${file}\n`).join("");
}

function batchTexts(root, commit, files) {
  if (files.length === 0) {
    return new Map();
  }
  return parseBatch(runGit(root, ["cat-file", "--batch"], objectNames(commit, files)), files);
}

function listScope(entries, rawScope) {
  const scope = scopeOf(rawScope);
  if (leavesRoot(scope)) {
    return { scope, files: [], problems: [`scope ${rawScope} resolves outside the checkout root`] };
  }
  const picked = entries.filter(({ file }) => inScope(file, scope) && !skippedBelow(file, scope));
  const problems = picked.map(entryProblem).filter(Boolean);
  const files = picked.filter((entry) => entryProblem(entry) === "").map((entry) => entry.file);
  return { scope, files: files.sort(), problems };
}

function cachedText(texts, file) {
  if (texts.has(file)) {
    return texts.get(file);
  }
  throw Object.assign(new Error(`${file} was not listed`), { code: "ENOENT" });
}

function gitTree(root, ref) {
  const commit = resolveCommit(root, ref);
  const entries = treeEntries(root, commit);
  const texts = new Map();
  const filesUnder = (rawScope) => {
    const listed = listScope(entries, rawScope);
    const unread = listed.files.filter((file) => !texts.has(file));
    for (const [file, text] of batchTexts(root, commit, unread)) {
      texts.set(file, text);
    }
    return listed;
  };
  return { filesUnder, read: (file) => cachedText(texts, file) };
}

function removedSince(root, commit, since) {
  const output = runGit(root, [...REMOVALS, `--since=${since}`, commit]).toString("utf8");
  return new Set(output.split(NAME_SEPARATORS).filter(Boolean));
}

function presentAt(root, commit, files) {
  const output = runGit(root, ["cat-file", "--batch-check"], objectNames(commit, files));
  const lines = output.toString("utf8").split("\n");
  return new Set(files.filter((_file, index) => !lines[index].endsWith(" missing")));
}

// git reads whole-second ISO dates.
function wholeSeconds(since) {
  const date = new Date(since);
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`not a date: ${since}`);
  }
  return date.toISOString().replace(MILLISECONDS, "Z");
}

// A file that no commit removed is left out, because the plan is the one that creates it.
function lostSince({ root, ref, since, files }) {
  if (files.length === 0) {
    return [];
  }
  const from = wholeSeconds(since);
  const commit = resolveCommit(root, ref);
  const present = presentAt(root, commit, files);
  const absent = files.filter((file) => !present.has(file));
  if (absent.length === 0) {
    return [];
  }
  const removed = removedSince(root, commit, from);
  return absent.filter((file) => removed.has(file));
}

export { GitError, gitTree, lostSince };

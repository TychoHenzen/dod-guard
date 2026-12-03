// What the step plan checks read about one ref comes from git objects only; the working tree never changes the answer.
// A submodule's objects come from its own repository in the checkout.
// biome-ignore lint/correctness/noNodejsModules: the step plan search reads a ref through git
import { spawnSync } from "node:child_process";
// biome-ignore lint/correctness/noNodejsModules: scopes are normalized with the same path rules as the checkout walk
import path from "node:path";

class GitError extends Error {}

// step-plan-walk.mjs skips the same names, and the test pins that both trees read the same files.
const SKIPPED = new Set([".git", "node_modules", "dist", ".quality", "coverage"]);
const MAX_BUFFER = 268_435_456; // 256 MB, the largest listing or blob batch read
const ENTRY = /^(\d+) (\w+) (\w+)\t([\s\S]+)$/u;
const TRAILING_SLASHES = /(.)\/+$/u;
const MILLISECONDS = /\.\d+Z$/u;
const NAME_SEPARATORS = /[\0\n]/u;
const SYMLINK_MODE = "120000";
const SUBMODULE = "commit"; // the object type ls-tree gives a submodule entry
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
  return [{ mode: match[1], type: match[2], oid: match[3], file: match[4] }];
}

// The files and submodules of one repository's commit. dir is the repository that holds their objects, and prefix is
// where its tree sits below the top repository.
function treeEntries(dir, commit, prefix) {
  const records = runGit(dir, ["ls-tree", "-r", "-z", "--full-tree", commit]).toString().split("\0");
  return records.flatMap(treeEntry).map((entry) => ({ ...entry, dir, file: `${prefix}${entry.file}` }));
}

// The entries of a submodule at the commit its parent records, or null when its repository in the checkout does not
// hold that commit, as in a submodule that was never initialized.
function submoduleEntries(root, { file, oid }) {
  const dir = path.join(root, file);
  try {
    resolveCommit(dir, oid);
  } catch (error) {
    if (error instanceof GitError) {
      return null;
    }
    throw error;
  }
  return treeEntries(dir, oid, `${file}/`);
}

// Lists each submodule once, the first time a scope reaches it.
function submoduleReader(root) {
  const listed = new Map();
  return (link) => {
    if (!listed.has(link.file)) {
      listed.set(link.file, submoduleEntries(root, link));
    }
    return listed.get(link.file);
  };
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

// A scope reaches a submodule that it lies inside, or that it covers outside a skipped directory.
function reaches(file, scope) {
  return inScope(scope, file) || (inScope(file, scope) && !skippedBelow(file, scope));
}

// The entries a scope can name, with each submodule it reaches replaced by that submodule's own. A submodule that
// cannot be listed stays as itself, and entryProblem reports it.
function expand(entries, scope, listSubmodule) {
  return entries.flatMap((entry) => {
    if (entry.type !== SUBMODULE) {
      return [entry];
    }
    if (!reaches(entry.file, scope)) {
      return [];
    }
    const inner = listSubmodule(entry);
    if (inner === null) {
      return [entry];
    }
    return expand(inner, scope, listSubmodule);
  });
}

// A submodule left by expand is already known to be reached, even when the scope names a path inside it.
function isPicked({ type, file }, scope) {
  return type === SUBMODULE || (inScope(file, scope) && !skippedBelow(file, scope));
}

function entryProblem({ mode, type, oid, file }) {
  if (type === SUBMODULE) {
    return `submodule ${file} was not searched: commit ${oid} is not in the checkout`;
  }
  if (mode === SYMLINK_MODE) {
    return `${file} is a symlink and was not searched`;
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

// Reads the blobs of the given entries into texts, with one batch for each repository that holds some.
function readBlobs(entries, texts) {
  for (const [dir, group] of Map.groupBy(entries, (entry) => entry.dir)) {
    const output = runGit(dir, ["cat-file", "--batch"], group.map((entry) => `${entry.oid}\n`).join(""));
    let offset = 0;
    for (const { file } of group) {
      const record = batchRecord(output, offset);
      texts.set(file, record.text);
      offset = record.next;
    }
  }
}

// ASSUMPTION: root is the repository's top level, because git resolves <commit>:<file> from there.
function objectNames(commit, files) {
  return files.map((file) => `${commit}:${file}\n`).join("");
}

function listScope(entries, rawScope, listSubmodule) {
  const scope = scopeOf(rawScope);
  if (leavesRoot(scope)) {
    return { scope, found: [], problems: [`scope ${rawScope} resolves outside the checkout root`] };
  }
  const picked = expand(entries, scope, listSubmodule).filter((entry) => isPicked(entry, scope));
  const problems = picked.map(entryProblem).filter(Boolean);
  const found = picked.filter((entry) => entryProblem(entry) === "");
  return { scope, found, problems };
}

function cachedText(texts, file) {
  if (texts.has(file)) {
    return texts.get(file);
  }
  throw Object.assign(new Error(`${file} was not listed`), { code: "ENOENT" });
}

function gitTree(root, ref) {
  const entries = treeEntries(root, resolveCommit(root, ref), "");
  const listSubmodule = submoduleReader(root);
  const texts = new Map();
  const filesUnder = (rawScope) => {
    const { scope, found, problems } = listScope(entries, rawScope, listSubmodule);
    readBlobs(
      found.filter((entry) => !texts.has(entry.file)),
      texts,
    );
    return { scope, files: found.map((entry) => entry.file).sort(), problems };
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

// Real repositories with an Assets submodule, for the tests that check every
// complete-pr move of HEAD takes the submodules along.
// biome-ignore lint/correctness/noNodejsModules: The fixtures write temporary repositories.
import { mkdtempSync, rmSync } from "node:fs";
// biome-ignore lint/correctness/noNodejsModules: The fixtures write temporary repositories.
import { tmpdir } from "node:os";
// biome-ignore lint/correctness/noNodejsModules: The fixtures write temporary repositories.
import { join } from "node:path";
import { commit, sh, writeFiles } from "../conflict-triage.test-support.mjs";

const IDENTITY = [
  ["user.name", "Submodule Test"],
  ["user.email", "submodule@example.invalid"],
  ["core.autocrlf", "false"],
  ["commit.gpgsign", "false"],
];

const SHA_HEX_DIGITS = 40;

function configure(repo) {
  for (const [key, value] of IDENTITY) {
    sh(repo, ["config", key, value]);
  }
}

function buildSubmoduleOrigin(root, base) {
  const sub = join(root, "sub");
  const origin = join(root, "origin.git");
  const work = join(root, "work");
  sh(root, ["init", "-q", "-b", "master", sub]);
  configure(sub);
  const first = commit(sub, { "asset.txt": "first\n" }, "first asset");
  const second = commit(sub, { "asset.txt": "second\n" }, "second asset");
  sh(root, ["init", "-q", "--bare", "-b", "master", origin]);
  sh(root, ["init", "-q", "-b", "master", work]);
  configure(work);
  sh(work, ["remote", "add", "origin", origin]);
  sh(work, ["submodule", "add", "-q", sub, "Assets"]);
  sh(join(work, "Assets"), ["checkout", "-q", first]);
  commit(work, { "README.md": "base\n", ...base }, "base");
  sh(work, ["push", "-q", "origin", "master"]);
  return { first, origin, second, sub, work };
}

// A commit no repository holds, for a pointer git cannot check out.
export const MISSING_COMMIT = "1".repeat(SHA_HEX_DIGITS);

// The commit a checkout's Assets submodule has checked out.
export function assetsHead(work) {
  return sh(join(work, "Assets"), ["rev-parse", "HEAD"]);
}

// Commits the given files and sets the Assets pointer in the same commit,
// without touching the submodule's working tree, so the pointer may name a
// commit the clone lacks.
export function commitWithAssets(work, { assets, files, message }) {
  writeFiles(work, files);
  const paths = Object.keys(files);
  if (paths.length > 0) {
    sh(work, ["add", "-A", "--", ...paths]);
  }
  sh(work, ["update-index", "--cacheinfo", `160000,${assets},Assets`]);
  sh(work, ["commit", "-q", "-m", message]);
  return sh(work, ["rev-parse", "HEAD"]);
}

// A submodule repository with two commits, a bare origin, and a clone of it
// on master whose Assets submodule is initialized at the first commit. A setup
// failure removes the temporary root before it rethrows.
export function createSubmoduleOrigin(base = {}) {
  const root = mkdtempSync(join(tmpdir(), "submodule-sync-"));
  const cleanup = () => rmSync(root, { force: true, recursive: true });
  try {
    return { ...buildSubmoduleOrigin(root, base), cleanup, root };
  } catch (error) {
    cleanup();
    throw error;
  }
}

// Clones origin without initializing its submodules. The clone sets autocrlf
// before its checkout, so no file starts out with Windows line endings that
// then read as a local change.
export function cloneOrigin(repos, name) {
  const target = join(repos.root, name);
  sh(repos.root, ["clone", "-q", "-c", "core.autocrlf=false", repos.origin, target]);
  configure(target);
  return target;
}

// Merges the pushed pull request branch into origin's master, after another
// change there has moved Assets, as the remote merge does.
export function mergeOnOrigin(repos, branch, assets) {
  const other = cloneOrigin(repos, "other");
  commitWithAssets(other, { assets, files: { "OTHER.md": "other\n" }, message: "move Assets" });
  sh(other, ["merge", "-q", "--no-ff", "--no-edit", `origin/${branch}`]);
  sh(other, ["push", "-q", "origin", "master"]);
}

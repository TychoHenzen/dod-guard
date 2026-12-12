import { spawnSync } from "node:child_process";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { loadRepoConfig } from "./exclusion-config.mjs";
import { exportTree } from "./merge-base-tree.mjs";
import { parseHunks } from "./pr-gate-hunks.mjs";
import { parseNameStatus } from "./pr-gate-paths.mjs";

const SCAN = fileURLToPath(new URL("../quality-scan.mjs", import.meta.url));

// A diff with every changed line can pass spawnSync's 1 MB default.
const MAX_OUTPUT = 512 * 1024 * 1024;
const RENAMES = ["-M", "--diff-filter=ACDMR"];
const PATCH = [
  "--unified=0",
  "--no-color",
  "--no-ext-diff",
  "--no-textconv",
  "--src-prefix=a/",
  "--dst-prefix=b/",
];

function git(args, cwd) {
  const result = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: MAX_OUTPUT,
  });
  if (result.error || result.status !== 0) {
    throw new Error(
      `git ${args[0]} failed: ${result.error?.message ?? result.stderr.trim()}`,
    );
  }
  return result.stdout;
}

export function changedFiles(base, cwd) {
  // Deleted files are included so removing a file that carried findings pays
  // down the cleanup quota.
  const range = `${base}...HEAD`;
  const listed = git(["diff", "--name-status", ...RENAMES, range], cwd);
  // ASSUMPTION: a file git shows as binary has no hunks, so its lines read
  // as unchanged.
  const hunks = parseHunks(git(["diff", ...PATCH, ...RENAMES, range], cwd));
  return parseNameStatus(listed).map((row) => ({
    ...row,
    hunks: hunks.get(row.path) ?? [],
  }));
}

function spawnFailure(result) {
  if (result.error) return result.error.message;
  return result.status === 0 ? undefined : result.stderr.trim();
}

// settings: the merge base's { excludes, registeredAttributes }, passed as
// flags because --no-config keeps the scanned tree's own
// .quality-guard.json out.
export function scanViolations(dir, { excludes, registeredAttributes = [] }) {
  const args = [
    SCAN,
    ".",
    "--format=json",
    `--root=${dir}`,
    "--no-config",
    ...excludes.map((x) => `--exclude=${x}`),
    ...registeredAttributes.map((name) => `--registered-attribute=${name}`),
  ];
  const result = spawnSync(process.execPath, args, {
    cwd: dir,
    encoding: "utf8",
    maxBuffer: MAX_OUTPUT,
  });
  const failure = spawnFailure(result);
  if (failure !== undefined) throw new Error(`quality-scan failed: ${failure}`);
  return summarizeScan(JSON.parse(result.stdout));
}

function summarizeScan(parsed) {
  return {
    violations: parsed.violations ?? [],
    fileCount: parsed.fileCount ?? 0,
  };
}

// The merge base is exported to a private directory, with no git worktree, so
// the scan sees exactly the upstream files. The settings in its
// .quality-guard.json (excludePaths and registered attributes) come from the
// merge base, so a pull request cannot change those. The --exclude flags do
// not: they arrive as options.excludes from the gate step, and in a GitHub
// pull_request workflow that step is the pull request's own workflow file, so
// a pull request that edits its own gate step can add exclusions here.
export function scanMergeBase(options, cwd) {
  const mergeBase = git(["merge-base", options.base, "HEAD"], cwd).trim();
  const { dir, cleanup } = exportTree(cwd, mergeBase);
  try {
    const repo = loadRepoConfig(dir);
    const excludes = [...options.excludes, ...repo.excludePaths];
    const { registeredAttributes } = repo;
    const settings = { excludes, registeredAttributes };
    const { violations } = scanViolations(dir, settings);
    return { mergeBase, ...settings, violations };
  } finally {
    cleanup();
  }
}

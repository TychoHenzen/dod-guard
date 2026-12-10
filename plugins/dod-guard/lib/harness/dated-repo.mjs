// A throwaway git repository whose commits carry chosen dates, for tests that read history.
// biome-ignore-all lint/correctness/noNodejsModules: test support that drives git and a repository on disk
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";

// Fixed identity, no signing and no line-ending conversion, and commitAt forces its add past ignore rules, so the
// machine's git config cannot change a result.
const SETTINGS = ["user.name=t", "user.email=t@example.com", "commit.gpgsign=false", "core.autocrlf=false"];
const CONFIG = SETTINGS.flatMap((setting) => ["-c", setting]);

function git(root, args, env = {}) {
  const result = spawnSync("git", [...CONFIG, "-C", root, ...args], {
    encoding: "utf8",
    // biome-ignore lint/style/noProcessEnv: git inherits this environment plus the variables the caller adds.
    env: { ...process.env, ...env },
  });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${result.stderr}`);
  }
  return result.stdout.trim();
}

function applyFile(root, file, text) {
  const target = path.join(root, file);
  if (text === null) {
    fs.rmSync(target, { force: true });
    return;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, text);
}

// Commits what the index holds, without staging the folder first. A test that reads commit subjects names its own.
function commitIndex(root, date, subject = "c") {
  // biome-ignore lint/style/useNamingConvention: git defines these environment variable names.
  git(root, ["commit", "-q", "--allow-empty", "-m", subject], { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date });
  return git(root, ["rev-parse", "HEAD"]);
}

// Writes each {file: text} entry, where null deletes the file, and stages the whole folder.
function stageFiles(root, files) {
  for (const [file, text] of Object.entries(files)) {
    applyFile(root, file, text);
  }
  git(root, ["add", "-A", "-f"]);
}

function commitAt(root, date, files) {
  stageFiles(root, files);
  return commitIndex(root, date);
}

async function withDatedRepo(use) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "dated-repo-"));
  try {
    git(root, ["init", "-q", "-b", "main"]);
    return await use(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

export { commitAt, commitIndex, git, stageFiles, withDatedRepo };

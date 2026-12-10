// An issue branch in a throwaway repository, and the resume-state CLI run against it, for the tests that need the
// commits a branch holds.
// biome-ignore-all lint/correctness/noNodejsModules: test support that writes the comments file the CLI reads
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { commitAt, commitIndex, git, stageFiles } from "../../../../lib/harness/dated-repo.mjs";
import { runCli } from "../resume-state.mjs";
import { BODY_TEXT } from "./handoff-proof-harness.mjs";
import { ME } from "./resume-fixtures.mjs";

const BRANCH = "codex/1-issue";
const MASTER_DATE = "2026-11-01T00:00:00Z";

// The readings the resume step takes from a branch: its tip, the tip's committer date, and its distance from master.
function readings(root, ref) {
  return {
    tip: git(root, ["rev-parse", ref]),
    tipDate: git(root, ["log", "-1", "--format=%cI", ref]),
    ahead: Number(git(root, ["rev-list", "--count", `origin/master..${ref}`])),
  };
}

// master holds a README, and origin/master points at it. The branch then makes one commit dated `date` for each
// {subject, files} in `commits`, where `files` maps a path to its text, and stays checked out.
function makeBranch(root, commits, date) {
  git(root, ["symbolic-ref", "HEAD", "refs/heads/master"]);
  git(root, ["update-ref", "refs/remotes/origin/master", commitAt(root, MASTER_DATE, { "README.md": "readme\n" })]);
  git(root, ["checkout", "-q", "-b", BRANCH]);
  for (const { subject, files } of commits) {
    stageFiles(root, files);
    commitIndex(root, date, subject);
  }
  return readings(root, "HEAD");
}

// Runs the CLI on these comments, or on the `raw` text of a comments file, with the branch readings in `tip` and the
// issue `body`, the #904 body by default. Without `root`, the checkout is a folder that is not a repository. A flag in
// `extra` overrides the one before it.
function runResume(t, { root, comments, raw = JSON.stringify(comments), body = BODY_TEXT, tip, extra = [] }) {
  const dir = mkdtempSync(path.join(tmpdir(), "resume-state-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "comments.json");
  writeFileSync(file, raw);
  const bodyFile = path.join(dir, "body.md");
  writeFileSync(bodyFile, body);
  const out = [];
  const err = [];
  const argv = [`--comments-file=${file}`, `--body-file=${bodyFile}`, `--author=${ME}`];
  argv.push(
    `--root=${root ?? dir}`,
    "--default=master",
    `--tip=${tip.tip}`,
    `--tip-date=${tip.tipDate}`,
    `--ahead=${tip.ahead}`,
    ...extra,
  );
  const code = runCli(argv, {
    stdout: { write: (text) => out.push(text) },
    stderr: { write: (text) => err.push(text) },
  });
  return { code, out: out.join(""), err: err.join("") };
}

export { BRANCH, makeBranch, runResume };

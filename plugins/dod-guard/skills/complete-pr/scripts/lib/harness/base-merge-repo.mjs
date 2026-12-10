// A repository whose branch carries its own work and whose main moves on, plus the runner for base-merge-chain.mjs.
// "Update branch" on the pull request page is a merge of main's tip with no edit of its own.
// biome-ignore-all lint/correctness/noNodejsModules: test support that drives a real repository and temporary files
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { commitAt, git } from "../../../../../lib/harness/dated-repo.mjs";
import {
  buildHandoff,
  ROWS_904,
  withCheckpoint,
} from "../../../../next-ticket/scripts/testing/handoff-proof-harness.mjs";
import { runCli } from "../../base-merge-chain.mjs";

const BRANCH = "codex/1400-update-branch";
const DATES = {
  base: "2026-01-01T00:00:00Z",
  branch: "2026-01-02T00:00:00Z",
  baseMoves: "2026-01-03T00:00:00Z",
  baseMovesAgain: "2026-01-04T00:00:00Z",
  newWork: "2026-01-05T00:00:00Z",
};

// Adds a commit to main and moves origin/main to it, as a merged pull request would, then returns to the branch.
function advanceBase(root, date, files) {
  git(root, ["checkout", "-q", "main"]);
  const tip = commitAt(root, date, files);
  git(root, ["update-ref", "refs/remotes/origin/main", tip]);
  git(root, ["checkout", "-q", BRANCH]);
  return tip;
}

// main holds two files and the branch adds its own work, the commit the checkpoint names. Then main moves on.
function startScenario(root, branchFiles = { "src/feature.txt": "feature\n" }) {
  commitAt(root, DATES.base, { "README.md": "readme\n", "shared.txt": "one\ntwo\nthree\n" });
  git(root, ["checkout", "-q", "-b", BRANCH]);
  const checkpointHead = commitAt(root, DATES.branch, branchFiles);
  const baseTip = advanceBase(root, DATES.baseMoves, { "docs/base.txt": "base\n" });
  return { checkpointHead, baseTip };
}

function updateBranch(root) {
  git(root, ["merge", "-q", "--no-ff", "--no-edit", "main"]);
  return git(root, ["rev-parse", "HEAD"]);
}

function collector() {
  const chunks = [];
  return { write: (text) => chunks.push(text), text: () => chunks.join("") };
}

// rows null writes a handoff with no ## Preflight checkpoint.
function handoffText(rows) {
  const handoff = buildHandoff(ROWS_904);
  if (rows === null) {
    return handoff;
  }
  return withCheckpoint(handoff, rows);
}

// Runs the check over a handoff whose checkpoint holds rows, with origin/main as the base.
function classify(root, headSha, rows) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "base-merge-chain-"));
  try {
    const handoffFile = path.join(dir, "handoff.md");
    fs.writeFileSync(handoffFile, handoffText(rows));
    const stdout = collector();
    const stderr = collector();
    const argv = [`--handoff-file=${handoffFile}`, `--head-sha=${headSha}`, "--base-ref=origin/main"];
    const status = runCli([...argv, `--repo-dir=${root}`], { stdout, stderr });
    return { status, json: JSON.parse(stdout.text() || "null"), stderr: stderr.text() };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// True when the check exited 1 with a refusal whose reasons hold the text.
function refusedWith(result, reason) {
  const reasons = result.json?.reasons ?? [];
  return result.status === 1 && result.json.outcome === "refused" && reasons.some((text) => text.includes(reason));
}

export { advanceBase, BRANCH, classify, collector, DATES, refusedWith, startScenario, updateBranch };

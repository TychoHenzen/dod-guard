import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { startTriage } from "./conflict-triage.mjs";
import { BRANCH, sh, textScenario, writeFiles } from "./conflict-triage.test-support.mjs";
import { commitMerge } from "./conflict-triage-commit.mjs";
import { applyExactDecisions } from "./conflict-triage-exact.mjs";
import { assertAllowedGitCommand, TRIAGE_GIT_SUBCOMMANDS } from "./conflict-triage-git.mjs";
import { pushMerge } from "./conflict-triage-push.mjs";
import { verifyResolution } from "./conflict-triage-resolution.mjs";

const BASES = [
  { id: "B1", text: "AC-1 keeps both values" },
  { id: "B2", text: "master's test pins the new contract" },
];
const COMBINED = [
  { basis: "B1", decision: "combine", path: "src/value.txt", questionIds: ["Q1"] },
  { basis: "B2", decision: "take-base", path: "test/value.test.js", questionIds: [] },
];

test("runs only allowlisted git commands", async () => {
  const scenario = textScenario();
  const used = new Set();
  const recording = (args, codes) => {
    used.add(args[0]);
    return scenario.git(args, codes);
  };
  try {
    const started = startTriage(recording, scenario.input);
    const state = { ...started, bases: BASES, decisions: COMBINED };
    applyExactDecisions(recording, state);
    writeFiles(scenario.work, { "src/value.txt": "branch\nmaster\n" });
    sh(scenario.work, ["add", "--", "src/value.txt"]);
    verifyResolution(recording, state);
    commitMerge(recording, { ...state, message: "merge" });
    commitMerge(recording, { ...state, amend: true });
    await pushMerge(recording, { ...state, branch: BRANCH, readPullRequest: () => scenario.pullRequest });
  } finally {
    scenario.cleanup();
  }
  assert.deepEqual([...used].sort(), [...TRIAGE_GIT_SUBCOMMANDS].sort());
});

test("refuses destructive git commands", () => {
  for (const forbidden of ["reset", "stash", "checkout", "rebase", "switch", "clean", "branch"]) {
    assert.ok(!TRIAGE_GIT_SUBCOMMANDS.includes(forbidden), forbidden);
  }
  const sha = "a".repeat(40);
  for (const args of [
    ["reset", "--hard", sha],
    ["stash"],
    ["checkout", "--", "src/value.txt"],
    ["rebase", "master"],
    ["restore", "--worktree", "."],
    ["restore", "--source", sha, "--staged", "--worktree", "--", "src/*"],
    ["restore", "--source", sha, "--staged", "--worktree", "--", ":(literal)."],
    ["restore", "--source", sha, "--staged", "--worktree", "--", ":(literal)src/.."],
    ["push", "--force", "origin", `${sha}:refs/heads/${BRANCH}`],
    ["push", "origin", `+${sha}:refs/heads/${BRANCH}`],
    ["push", "--force-with-lease", `${sha}:refs/heads/${BRANCH}`],
    ["merge", "master"],
    ["commit", "--no-verify", "-m", "merge"],
    ["diff", "--no-verify"],
  ]) {
    assert.throws(() => assertAllowedGitCommand(args), { code: "forbidden_git_command" }, args.join(" "));
  }
});

test("allowlist source check: only the guarded git runner spawns a program", () => {
  // Every git call goes through the guarded runner, and the triage modules call no
  // other program, so they cannot reach gh merge --admin either.
  const dir = new URL("./", import.meta.url);
  const modules = readdirSync(dir).filter((name) => /^conflict-triage(?:-[a-z-]+)?\.mjs$/.test(name));
  const sources = new Map(modules.map((name) => [name, readFileSync(new URL(name, dir), "utf8")]));
  const spawns = [...sources].filter(([, source]) => source.includes("spawnSync("));
  assert.deepEqual(
    spawns.map(([name]) => name),
    ["conflict-triage-git.mjs"],
  );
  const git = sources.get("conflict-triage-git.mjs");
  assert.equal(git.match(/spawnSync\(/g).length, 1);
  assert.ok(git.includes('spawnSync("git", args'));
  for (const [name, source] of sources) {
    assert.ok(!/execFile|execSync|exec\(|"gh"/.test(source), name);
  }
});

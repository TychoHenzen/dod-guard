import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { startTriage } from "./conflict-triage.mjs";
import { BRANCH, originHead, sh, stopOf, textScenario, writeFiles } from "./conflict-triage.test-support.mjs";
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

function resolveCombined(scenario) {
  writeFiles(scenario.work, { "src/value.txt": "branch\nmaster\n", "test/value.test.js": "expect(3);\n" });
  sh(scenario.work, ["add", "src/value.txt", "test/value.test.js"]);
}

test("merges the recorded base and pushes a judged conflict as one two-parent commit", async () => {
  const scenario = textScenario();
  try {
    const started = startTriage(scenario.git, scenario.input);
    assert.equal(started.recordedBase, scenario.baseSha);
    assert.deepEqual(started.conflicts, [
      { class: "source", code: "UU", path: "src/value.txt" },
      { class: "test", code: "UU", path: "test/value.test.js" },
    ]);
    resolveCombined(scenario);
    const state = { ...started, bases: BASES, decisions: COMBINED };
    assert.deepEqual(verifyResolution(scenario.git, state), { ok: true, problems: [] });
    const mergeSha = commitMerge(scenario.git, { ...state, message: "Merge master into the PBI branch" });
    assert.deepEqual(verifyResolution(scenario.git, state), { ok: true, problems: [] });
    const pushed = await pushMerge(scenario.git, {
      ...state,
      branch: BRANCH,
      readPullRequest: () => scenario.pullRequest,
    });
    assert.equal(pushed.mergeSha, mergeSha);
    assert.equal(pushed.remoteHead, mergeSha);
    assert.equal(originHead(scenario), mergeSha);
    assert.equal(
      sh(scenario.work, ["rev-list", "--parents", "-n", "1", mergeSha]),
      `${mergeSha} ${scenario.trustedHead} ${scenario.baseSha}`,
    );
  } finally {
    scenario.cleanup();
  }
});

test("reports markers, whitespace, unstaged edits, and decisions the resolution does not show", () => {
  const scenario = textScenario();
  try {
    const started = startTriage(scenario.git, scenario.input);
    const judged = { ...started, bases: BASES };
    // A basis id the bases list does not state, and a stated basis with no
    // text, are both no basis.
    const unstated = stopOf(() =>
      verifyResolution(scenario.git, { ...judged, decisions: [{ ...COMBINED[0], basis: "B9" }, COMBINED[1]] }),
    );
    assert.equal(unstated.code, "decision_without_basis");
    assert.deepEqual(unstated.details.paths, ["src/value.txt"]);
    const blank = [{ ...BASES[0], text: " " }, BASES[1]];
    const unbased = stopOf(() => verifyResolution(scenario.git, { ...started, bases: blank, decisions: COMBINED }));
    assert.deepEqual(unbased.details.paths, ["src/value.txt"]);
    const judgedStop = stopOf(() =>
      verifyResolution(scenario.git, { ...judged, decisions: [{ ...COMBINED[0], decision: "stop" }, COMBINED[1]] }),
    );
    assert.equal(judgedStop.code, "decision_without_basis");

    writeFiles(scenario.work, { "src/value.txt": "<<<<<<< HEAD\nbranch \n=======\nmaster\n>>>>>>> base\n" });
    sh(scenario.work, ["add", "src/value.txt"]);
    writeFiles(scenario.work, { "test/value.test.js": "expect(3);\n" });
    const decisions = [{ ...COMBINED[0] }, { ...COMBINED[1], decision: "take-branch" }];
    const result = verifyResolution(scenario.git, { ...judged, decisions });
    const problems = result.problems.map((entry) => `${entry.path}: ${entry.problem.split("\n")[0]}`);
    assert.equal(result.ok, false);
    assert.ok(problems.includes("test/value.test.js: still unmerged"), problems.join("; "));
    assert.ok(problems.includes("src/value.txt: conflict markers remain"), problems.join("; "));
    assert.ok(
      problems.some((entry) => entry.startsWith("null: git diff --check")),
      problems.join("; "),
    );
    assert.ok(problems.includes("test/value.test.js: decision take-branch is not visible in the resolution"));
  } finally {
    scenario.cleanup();
  }
});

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

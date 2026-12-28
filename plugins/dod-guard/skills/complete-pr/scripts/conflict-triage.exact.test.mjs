import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { startTriage } from "./lib/conflict-triage.mjs";
import { createScenario, sh, writeFiles } from "./lib/conflict-triage.test-support.mjs";
import { listConflicts } from "./lib/conflict-triage-checkout.mjs";
import { assertAllowedGitCommand } from "./lib/conflict-triage-git.mjs";

const command = fileURLToPath(new URL("./conflict-triage.mjs", import.meta.url));
const literal = "src/file[1].txt";
const similar = "src/file1.txt";
const paths = [literal, similar, ...Array.from({ length: 7 }, (_, index) => `src/extra-${index}.txt`)];

function fixture() {
  const files = (label) => Object.fromEntries(paths.map((path) => [path, `${label}: ${path}\n`]));
  const scenario = createScenario({ base: files("original"), branch: files("branch"), master: files("base") });
  const state = join(scenario.root, "state.json");
  const decisions = join(scenario.root, "judgement.json");
  const judgement = {
    bases: [{ id: "B1", text: "Each path follows the selected contract." }],
    decisions: paths.map((path) => ({
      path,
      decision: path === literal ? "take-branch" : path === similar ? "combine" : "take-base",
      basis: "B1",
    })),
  };
  return {
    ...scenario,
    judgement,
    start() {
      writeFileSync(state, JSON.stringify(startTriage(scenario.git, scenario.input)));
    },
    run(action) {
      writeFileSync(decisions, JSON.stringify(judgement));
      return spawnSync(process.execPath, [command, action, "--state", state, "--decisions", decisions], {
        cwd: scenario.work,
        encoding: "utf8",
        windowsHide: true,
      });
    },
  };
}

test("stages exact sides in a nine-path merge without touching the combine path", () => {
  const s = fixture();
  try {
    s.start();
    const result = s.run("apply-exact");
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.deepEqual(JSON.parse(result.stdout).applied.sort(), paths.filter((path) => path !== similar).sort());
    assert.deepEqual(
      listConflicts(s.git).map(({ path }) => path),
      [similar],
    );
    assert.equal(sh(s.work, ["rev-parse", `:${literal}`]), sh(s.work, ["rev-parse", `${s.trustedHead}:${literal}`]));
    for (const path of paths.slice(2)) {
      assert.equal(sh(s.work, ["rev-parse", `:${path}`]), sh(s.work, ["rev-parse", `${s.baseSha}:${path}`]));
    }
    assert.deepEqual(JSON.parse(s.run("apply-exact").stdout), { applied: [] });
    writeFiles(s.work, { [similar]: "combined contract\n" });
    sh(s.work, ["add", "--", similar]);
    const verified = s.run("verify");
    assert.equal(verified.status, 0, verified.stderr || verified.stdout);
    assert.deepEqual(JSON.parse(verified.stdout), { ok: true, problems: [] });
  } finally {
    s.cleanup();
  }
});

test("rejects incomplete judgement and staged edits before restoring any path", () => {
  const s = fixture();
  try {
    s.start();
    const omitted = s.judgement.decisions.pop();
    const invalid = s.run("apply-exact");
    assert.equal(JSON.parse(invalid.stdout).stop, "invalid_exact_judgement");
    assert.equal(listConflicts(s.git).length, paths.length);
    s.judgement.decisions.push(omitted);
    writeFiles(s.work, { [literal]: "manual change\n" });
    sh(s.work, ["add", "--", `:(literal)${literal}`]);
    const mismatch = s.run("apply-exact");
    assert.equal(JSON.parse(mismatch.stdout).stop, "exact_resolution_mismatch");
    assert.equal(sh(s.work, ["show", `:${literal}`]), "manual change");
    assert.equal(listConflicts(s.git).length, paths.length - 1);
  } finally {
    s.cleanup();
  }
});

test("the restore allowlist refuses wildcard paths and arbitrary revisions", () => {
  for (const [source, path] of [
    ["a".repeat(40), "src/*"],
    ["HEAD", ":(literal)src/file.txt"],
  ]) {
    assert.throws(
      () => assertAllowedGitCommand(["restore", "--source", source, "--staged", "--worktree", "--", path]),
      { code: "forbidden_git_command" },
    );
  }
});

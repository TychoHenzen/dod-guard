// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: The tests address fixture files.
import { join } from "node:path";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { startTriage } from "./conflict-triage.mjs";
import { sh, writeFiles } from "./conflict-triage.test-support.mjs";
import { commitMerge } from "./conflict-triage-commit.mjs";
import { assertAllowedGitCommand } from "./conflict-triage-git.mjs";
import { abortOwnMerge } from "./conflict-triage-own-merge.mjs";
import { verifyResolution } from "./conflict-triage-resolution.mjs";
import { useFileSubmodules } from "./testing/git-file-protocol.mjs";
import { assetsHead } from "./testing/submodule-fixture.mjs";
import { createSubmoduleTriage } from "./testing/submodule-triage-fixture.mjs";

useFileSubmodules();

const BASES = [{ id: "B1", text: "AC-1 keeps both values" }];
const DECISIONS = [{ basis: "B1", decision: "combine", path: "src/value.txt", questionIds: [] }];

// Resolves the text conflict and stages the whole tree, as a hand resolution in CardCleaner did.
function resolveWithAddAll(scenario, started) {
  writeFiles(scenario.work, { "src/value.txt": "branch\nmaster\n" });
  sh(scenario.work, ["add", "-A"]);
  return { ...started, bases: BASES, decisions: DECISIONS };
}

test("start moves the submodule with the merge, so a whole-tree add keeps the base's pointer", () => {
  const scenario = createSubmoduleTriage();
  try {
    const started = startTriage(scenario.git, scenario.input);
    assert.deepEqual(started.conflicts, [{ class: "source", code: "UU", path: "src/value.txt" }]);
    assert.deepEqual(Object.entries(started.gitlinks), [["Assets", scenario.second]]);
    assert.equal(assetsHead(scenario.work), scenario.second);
    // Only the merge shows: the staged pointer and the conflict, with no unstaged submodule change.
    assert.equal(sh(scenario.work, ["status", "--porcelain"]), "M  Assets\nUU src/value.txt");

    const state = resolveWithAddAll(scenario, started);
    assert.deepEqual(verifyResolution(scenario.git, state), { ok: true, problems: [] });
    const mergeSha = commitMerge(scenario.git, { ...state, message: "Merge master into the PBI branch" });

    assert.equal(sh(scenario.work, ["rev-parse", `${mergeSha}:Assets`]), scenario.second);
    assert.deepEqual(verifyResolution(scenario.git, state), { ok: true, problems: [] });
    assert.equal(sh(scenario.work, ["status", "--porcelain"]), "");
  } finally {
    scenario.cleanup();
  }
});

test("verify refuses a resolution that stages the trusted head's submodule pointer", () => {
  const scenario = createSubmoduleTriage();
  try {
    const started = startTriage(scenario.git, scenario.input);
    sh(join(scenario.work, "Assets"), ["checkout", "-q", scenario.first]);

    const verdict = verifyResolution(scenario.git, resolveWithAddAll(scenario, started));

    assert.deepEqual(verdict, {
      ok: false,
      problems: [
        { path: "Assets", problem: `submodule pointer ${scenario.first} is not the merge result ${scenario.second}` },
      ],
    });
  } finally {
    scenario.cleanup();
  }
});

test("abort moves the submodule back to the commit the trusted head records", () => {
  const scenario = createSubmoduleTriage();
  try {
    const started = startTriage(scenario.git, scenario.input);
    assert.equal(assetsHead(scenario.work), scenario.second);

    assert.equal(abortOwnMerge(scenario.git, started.recordedBase), "aborted");

    assert.equal(assetsHead(scenario.work), scenario.first);
    assert.equal(sh(scenario.work, ["status", "--porcelain"]), "");
  } finally {
    scenario.cleanup();
  }
});

test("the triage runs only the one submodule update form", () => {
  assert.doesNotThrow(() => assertAllowedGitCommand(["submodule", "update", "--recursive", "-q"]));
  for (const args of [
    ["submodule", "foreach", "git clean -fdx"],
    ["submodule", "update", "--init", "--recursive", "-q"],
    ["submodule", "update", "--recursive", "--force", "-q"],
    ["submodule", "deinit", "-f", "Assets"],
    ["submodule", "update", "--recursive"],
    ["submodule", "update --recursive", "-q"],
  ]) {
    assert.throws(() => assertAllowedGitCommand(args), { code: "forbidden_git_command" }, args.join(" "));
  }
});

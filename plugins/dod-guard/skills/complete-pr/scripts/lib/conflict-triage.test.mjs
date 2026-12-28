import assert from "node:assert/strict";
import test from "node:test";
import { startTriage } from "./conflict-triage.mjs";
import { BRANCH, originHead, sh, stopOf, textScenario, writeFiles } from "./conflict-triage.test-support.mjs";
import { commitMerge } from "./conflict-triage-commit.mjs";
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

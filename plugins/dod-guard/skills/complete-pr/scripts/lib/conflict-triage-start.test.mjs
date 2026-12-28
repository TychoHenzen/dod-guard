import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { startTriage } from "./conflict-triage.mjs";
import { createScenario, originHead, sh, stopOf, textScenario, writeFiles } from "./conflict-triage.test-support.mjs";
import { readMergeHead } from "./conflict-triage-checkout.mjs";
import { commitMerge } from "./conflict-triage-commit.mjs";
import { checkRegeneration } from "./conflict-triage-generators.mjs";
import { abortOwnMerge } from "./conflict-triage-own-merge.mjs";
import { verifyResolution } from "./conflict-triage-resolution.mjs";

test("classifies a path as a test by a directory segment or a file suffix, not by a substring", () => {
  const paths = [
    "tests/a.mjs",
    "src/__tests__/a.js",
    "a.test.mjs",
    "pkg/Test/x.js",
    "src/testing/a.js",
    "src/latest/a.js",
    "test",
  ];
  const side = (label) => Object.fromEntries(paths.map((path) => [path, `${label}\n`]));
  const scenario = createScenario({ base: side("base"), branch: side("branch"), master: side("master") });
  try {
    const started = startTriage(scenario.git, scenario.input);
    const classes = Object.fromEntries(started.conflicts.map((conflict) => [conflict.path, conflict.class]));
    assert.deepEqual(classes, {
      "a.test.mjs": "test",
      "pkg/Test/x.js": "test",
      "src/__tests__/a.js": "test",
      "src/latest/a.js": "source",
      "src/testing/a.js": "source",
      test: "source",
      "tests/a.mjs": "test",
    });
  } finally {
    scenario.cleanup();
  }
});

test("stops on a binary conflict and aborts only its own merge", () => {
  const scenario = createScenario({
    base: { "assets/icon.bin": "a\0base" },
    branch: { "assets/icon.bin": "a\0branch" },
    master: { "assets/icon.bin": "a\0master" },
  });
  try {
    const stop = stopOf(() => startTriage(scenario.git, scenario.input));
    assert.equal(stop.code, "unresolvable_paths");
    assert.deepEqual(stop.details.paths, ["assets/icon.bin (binary)"]);
    assert.equal(stop.details.merge, "aborted");
    assert.match(stop.details.decisionNeeded, /by hand/);
    assert.equal(readMergeHead(scenario.git), null);
    assert.equal(sh(scenario.work, ["rev-parse", "HEAD"]), scenario.trustedHead);
    assert.equal(originHead(scenario), scenario.trustedHead);
  } finally {
    scenario.cleanup();
  }
});

// The record holds one line per conflicted path and a fixed number of them, so
// a merge too large for it stops before any stage and leaves no merge behind.
test("stops a merge with more conflicted paths, or a longer path, than one record holds", () => {
  const sides = (paths) => (label) => Object.fromEntries(paths.map((path) => [path, `${label}\n`]));
  const many = sides(Array.from({ length: 13 }, (_, at) => `src/file-${at}.txt`));
  const long = sides([`src/${"a".repeat(153)}.txt`]);
  for (const side of [many, long]) {
    const scenario = createScenario({ base: side("base"), branch: side("branch"), master: side("master") });
    try {
      const stop = stopOf(() => startTriage(scenario.git, scenario.input));
      assert.equal(stop.code, "oversized_conflicts");
      assert.equal(stop.details.merge, "aborted");
      assert.equal(stop.details.conflicts, undefined);
      assert.equal(readMergeHead(scenario.git), null);
      assert.equal(sh(scenario.work, ["status", "--porcelain"]), "");
    } finally {
      scenario.cleanup();
    }
  }
});

test("stops on a path modified on one side and deleted on the other", () => {
  const scenario = createScenario({
    base: { "src/gone.txt": "one\n" },
    branch: { "src/gone.txt": null },
    master: { "src/gone.txt": "two\n" },
  });
  try {
    const stop = stopOf(() => startTriage(scenario.git, scenario.input));
    assert.deepEqual(stop.details.paths, ["src/gone.txt (modify-delete)"]);
    assert.equal(stop.details.merge, "aborted");
    assert.equal(originHead(scenario), scenario.trustedHead);
  } finally {
    scenario.cleanup();
  }
});

test("aborts its own merge when a git read fails after the merge starts", () => {
  const scenario = textScenario();
  try {
    const failing = (args, codes) => {
      if (args[0] === "ls-files") {
        throw new Error("simulated read failure");
      }
      return scenario.git(args, codes);
    };
    assert.throws(() => startTriage(failing, scenario.input), /simulated read failure/);
    assert.equal(readMergeHead(scenario.git), null);
    assert.equal(sh(scenario.work, ["rev-parse", "HEAD"]), scenario.trustedHead);
    assert.equal(sh(scenario.work, ["status", "--porcelain"]), "");
  } finally {
    scenario.cleanup();
  }
});

test("classifies a declared generated path and stops on an undeclared one", () => {
  const files = (side) => ({ "dist/out.js": `// @generated\nconsole.log("${side}");\n` });
  const declared = createScenario({ base: files("base"), branch: files("branch"), master: files("master") });
  try {
    const generators = [{ command: "node build.mjs", paths: ["dist/*.js"] }];
    const started = startTriage(declared.git, { ...declared.input, generators });
    assert.deepEqual(started.conflicts, [{ class: "generated", code: "UU", path: "dist/out.js" }]);
  } finally {
    declared.cleanup();
  }
  const undeclared = createScenario({ base: files("base"), branch: files("branch"), master: files("master") });
  try {
    const stop = stopOf(() => startTriage(undeclared.git, undeclared.input));
    assert.deepEqual(stop.details.paths, ["dist/out.js (undeclared-generated)"]);
    assert.equal(stop.details.merge, "aborted");
  } finally {
    undeclared.cleanup();
  }
});

test("regenerates a declared generated path and accepts only its declared outputs", () => {
  const files = (side) => ({ "dist/out.js": `// @generated\nconsole.log("${side}");\n`, "src/value.txt": `${side}\n` });
  // Trailing whitespace that master brings in unchanged, or that the generator
  // writes, is not the triage's text, so it must not fail verification.
  const scenario = createScenario({
    base: files("base"),
    branch: files("branch"),
    master: { ...files("master"), "docs/notes.txt": "master note \n" },
  });
  const generators = [{ command: "node build.mjs", paths: ["dist/*.js"] }];
  const rebuilt = '// @generated\nconsole.log("branch master"); \n';
  try {
    const started = startTriage(scenario.git, { ...scenario.input, generators });
    assert.deepEqual(
      started.conflicts.map((conflict) => conflict.class),
      ["generated", "source"],
    );
    writeFiles(scenario.work, { "src/value.txt": "branch\nmaster\n" });
    sh(scenario.work, ["add", "src/value.txt"]);
    // The declared generator rewrites its output from the resolved sources.
    writeFiles(scenario.work, { "dist/out.js": rebuilt });
    assert.deepEqual(checkRegeneration(scenario.git, { generators }), {
      generatedPaths: ["dist/out.js"],
      ok: true,
      problems: [],
    });
    sh(scenario.work, ["add", "dist/out.js"]);
    assert.deepEqual(checkRegeneration(scenario.git, { expectClean: true, generators }), {
      generatedPaths: [],
      ok: true,
      problems: [],
    });

    writeFiles(scenario.work, { "src/stray.txt": "stray\n" });
    assert.deepEqual(checkRegeneration(scenario.git, { generators }).problems, [
      { path: "src/stray.txt", problem: "the generator changed a path it does not declare" },
    ]);
    rmSync(join(scenario.work, "src/stray.txt"));
    writeFiles(scenario.work, { "dist/out.js": `${rebuilt}// again\n` });
    assert.deepEqual(checkRegeneration(scenario.git, { expectClean: true, generators }).problems, [
      { path: "dist/out.js", problem: "the generator changed this path again (drift)" },
    ]);
    writeFiles(scenario.work, { "dist/out.js": rebuilt });

    const bases = [
      { id: "B1", text: "the declared generator rebuilt it" },
      { id: "B2", text: "AC-1 keeps both values" },
    ];
    const decisions = [
      { basis: "B1", decision: "regenerate", path: "dist/out.js" },
      { basis: "B2", decision: "combine", path: "src/value.txt" },
    ];
    const judged = { ...started, bases, generators };
    const misjudged = [decisions[0], { ...decisions[1], decision: "regenerate" }];
    assert.deepEqual(verifyResolution(scenario.git, { ...judged, decisions: misjudged }).problems, [
      { path: "src/value.txt", problem: "only a declared generated path can be regenerated" },
    ]);
    // The rebuilt bundle differs from both sides, so a combine decision would
    // look visible; only the generated-path rule catches it.
    const handPicked = [{ ...decisions[0], decision: "combine" }, decisions[1]];
    assert.deepEqual(verifyResolution(scenario.git, { ...judged, decisions: handPicked }).problems, [
      { path: "dist/out.js", problem: "a declared generated path must be regenerated" },
    ]);
    assert.deepEqual(verifyResolution(scenario.git, { ...judged, decisions }), { ok: true, problems: [] });
    const mergeSha = commitMerge(scenario.git, { ...started, message: "merge" });
    assert.equal(
      sh(scenario.work, ["rev-list", "--parents", "-n", "1", mergeSha]),
      `${mergeSha} ${scenario.trustedHead} ${scenario.baseSha}`,
    );
    assert.equal(sh(scenario.work, ["show", `${mergeSha}:dist/out.js`]), rebuilt.trim());
  } finally {
    scenario.cleanup();
  }
});

test("checks every precondition before any write", () => {
  const scenario = textScenario();
  try {
    const cases = [
      ["pull_request_not_open", { pullRequest: { ...scenario.pullRequest, state: "CLOSED" } }],
      ["fork_head", { pullRequest: { ...scenario.pullRequest, headRepository: "fork/repo" } }],
      ["base_not_default", { pullRequest: { ...scenario.pullRequest, baseBranch: "release" } }],
      ["trusted_head_invalid", { trustedHead: "abc" }],
      ["head_moved", { pullRequest: { ...scenario.pullRequest, headSha: scenario.baseSha } }],
      ["base_not_local", { pullRequest: { ...scenario.pullRequest, baseSha: "f".repeat(40) } }],
      ["wrong_branch", { pullRequest: { ...scenario.pullRequest, headBranch: "codex/2-other" } }],
    ];
    for (const [code, override] of cases) {
      const stop = stopOf(() => startTriage(scenario.git, { ...scenario.input, ...override }));
      assert.equal(stop.code, code);
    }
    writeFiles(scenario.work, { "notes.txt": "pending\n" });
    assert.equal(stopOf(() => startTriage(scenario.git, scenario.input)).code, "worktree_dirty");
    rmSync(join(scenario.work, "notes.txt"));
    const invalid = { ...scenario.input, generators: [{ command: "", paths: [] }] };
    assert.equal(stopOf(() => startTriage(scenario.git, invalid)).code, "generators_invalid");
    assert.equal(readMergeHead(scenario.git), null);
    assert.equal(sh(scenario.work, ["status", "--porcelain"]), "");
  } finally {
    scenario.cleanup();
  }
});

test("aborts only a merge of the recorded base", () => {
  const scenario = textScenario();
  try {
    assert.equal(abortOwnMerge(scenario.git, scenario.baseSha), "none");
    const otherTree = `${scenario.baseSha}^{tree}`;
    const other = sh(scenario.work, ["commit-tree", otherTree, "-p", scenario.baseSha, "-m", "other"]);
    spawnSync("git", ["merge", "--no-ff", "--no-commit", other], { cwd: scenario.work });
    assert.equal(abortOwnMerge(scenario.git, scenario.baseSha), "not-owned");
    assert.equal(readMergeHead(scenario.git), other);
  } finally {
    scenario.cleanup();
  }
});

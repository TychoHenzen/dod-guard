// Classification of C# test files (#1447). The folder and .test. rules, and the binary and generated
// classes, are tested in conflict-triage.test.mjs.
import assert from "node:assert/strict";
import test from "node:test";
import { startTriage } from "./conflict-triage.mjs";
import { createScenario } from "./conflict-triage.test-support.mjs";
import { classifyConflicts } from "./conflict-triage-classify.mjs";

const CARD_CLEANER_PATH = "UnitTests/Features/Deckbuilder/Tiles/Loading/VariationModeParsingTest.cs";
const SHA_LENGTH = 40;
// The index stages of a conflicted path: the base, then the branch and the merged-in side.
const MERGED_IN_STAGE = 3;
const STAGES = [1, 2, MERGED_IN_STAGE];
const SYMLINK_MODE = "120000";
const GITLINK_MODE = "160000";

function classesOfConflictedPaths(paths) {
  const side = (label) => Object.fromEntries(paths.map((path) => [path, `${label}\n`]));
  const scenario = createScenario({ base: side("base"), branch: side("branch"), master: side("master") });
  try {
    const started = startTriage(scenario.git, scenario.input);
    return Object.fromEntries(started.conflicts.map((conflict) => [conflict.path, conflict.class]));
  } finally {
    scenario.cleanup();
  }
}

test("classifies a C# file under UnitTests or named *Test.cs or *Tests.cs as a test, and Contest.cs as source", () => {
  const classes = classesOfConflictedPaths([
    CARD_CLEANER_PATH,
    "src/unittests/Parser.cs",
    "src/ParserTest.cs",
    "src/ParserTests.cs",
    "src/Contest.cs",
    "src/Latest.cs",
    "src/Parser.cs",
  ]);
  assert.deepEqual(classes, {
    [CARD_CLEANER_PATH]: "test",
    "src/unittests/Parser.cs": "test",
    "src/ParserTest.cs": "test",
    "src/ParserTests.cs": "test",
    "src/Contest.cs": "source",
    "src/Latest.cs": "source",
    "src/Parser.cs": "source",
  });
});

test("keeps a .spec. name as a test file", () => {
  assert.deepEqual(classesOfConflictedPaths(["src/parser.spec.ts", "src/parser.ts"]), {
    "src/parser.spec.ts": "test",
    "src/parser.ts": "source",
  });
});

// A symlink or gitlink conflict is classified from its file modes alone, before any blob is read, so
// the runner is never called.
test("keeps a symlink or gitlink conflict out of the test and source classes", () => {
  const stagesAt = (mode) => STAGES.map((stage) => ({ mode, sha: "a".repeat(SHA_LENGTH), stage }));
  const conflicts = [
    { code: "UU", path: "UnitTests/link", stages: stagesAt(SYMLINK_MODE) },
    { code: "UU", path: "UnitTests/module", stages: stagesAt(GITLINK_MODE) },
  ];
  const neverCalled = () => assert.fail("a symlink or gitlink conflict reads no blob");
  assert.deepEqual(
    classifyConflicts(neverCalled, conflicts).map(({ class: kind, path }) => [path, kind]),
    [
      ["UnitTests/link", "unclassified"],
      ["UnitTests/module", "unclassified"],
    ],
  );
});

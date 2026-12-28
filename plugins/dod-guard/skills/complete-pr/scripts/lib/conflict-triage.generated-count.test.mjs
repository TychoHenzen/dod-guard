import assert from "node:assert/strict";
import test from "node:test";
import { TRIAGE_LIMITS } from "../../../../lib/triage-limits.mjs";
import { startTriage } from "./conflict-triage.mjs";
import { createScenario, stopOf } from "./conflict-triage.test-support.mjs";

// Nobody judges a declared generated path, so it uses up none of the record's
// lines: a full set of judged paths still starts beside the generated ones.
const GENERATORS = [{ command: "node build.mjs", paths: ["dist/*.js"] }];
const JUDGED = Array.from({ length: TRIAGE_LIMITS.conflicts }, (_, at) => `src/file-${at}.txt`);
const GENERATED = ["dist/out-0.js", "dist/out-1.js", "dist/out-2.js", "dist/out-3.js"];

// A scenario where every one of the paths conflicts between the branch and master.
function conflictingIn(paths) {
  const side = (label) => Object.fromEntries(paths.map((path) => [path, `${label}\n`]));
  return createScenario({ base: side("base"), branch: side("branch"), master: side("master") });
}

test("starts a triage whose judged paths fit, beside any declared generated paths", () => {
  const scenario = conflictingIn([...JUDGED, ...GENERATED]);
  try {
    const started = startTriage(scenario.git, { ...scenario.input, generators: GENERATORS });
    const classes = started.conflicts.map((conflict) => conflict.class);
    assert.equal(classes.length, JUDGED.length + GENERATED.length);
    assert.equal(classes.filter((found) => found === "generated").length, GENERATED.length);
  } finally {
    scenario.cleanup();
  }
});

test("stops on one judged path too many and reports both counts", () => {
  const scenario = conflictingIn([...JUDGED, "src/one-more.txt", ...GENERATED]);
  try {
    const stop = stopOf(() => startTriage(scenario.git, { ...scenario.input, generators: GENERATORS }));
    assert.equal(stop.code, "oversized_conflicts");
    assert.deepEqual([stop.details.count, stop.details.generated], [JUDGED.length + 1, GENERATED.length]);
    assert.equal(stop.details.merge, "aborted");
  } finally {
    scenario.cleanup();
  }
});

// Runs the rows that step 2 of "Early preflight checkpoint" in submit-draft-pr tells the maintainer to write through
// the code that reads them: the collapse command, which cannot take a context that has no run, and the checkpoint
// remainder, which must treat a pending row with an empty run id and workflow as a well-formed row that is not
// passing yet, not as a malformed one. checkpoint-required-contexts.test.mjs pins the step's wording.
import assert from "node:assert/strict";
import { test } from "node:test";
import { collapseContextRuns } from "../../../lib/context-runs.mjs";
import { checkpointRemainder } from "../../../lib/preflight-checkpoint.mjs";

const HEAD = "abc1234";
const REF = "refs/heads/codex/1452-example";
// Six contexts that dod-guard's protection does not require, as another repository's protection might.
const OTHER_SIX = ["lint", "unit", "integration", "e2e", "coverage", "docs"];
const STARTED = ["lint", "unit"];
const LINT_RUN_ID = 101;
const UNIT_PUSH_RUN_ID = 201;
const UNIT_PULL_REQUEST_RUN_ID = 202;

function started(context, event, runId) {
  return {
    context,
    provider: "github-actions",
    workflow: "ci",
    runId,
    event,
    ref: REF,
    headSha: HEAD,
    state: "present",
  };
}

function notStarted(context) {
  return { context, provider: "", workflow: "", runId: "", ref: REF, headSha: HEAD, state: "pending" };
}

test("the collapse command stops on a context with no run, which is why step 2 keeps it out of the runs file", () => {
  const result = collapseContextRuns([{ context: "unit", state: "pending", runId: "", workflow: "" }]);

  assert.deepEqual(result, { rows: [], problems: ["run 1 is malformed"] });
});

test("a head where no context has started has nothing to collapse, so its six rows are all pending", () => {
  assert.deepEqual(collapseContextRuns([]), { rows: [], problems: ["no runs to collapse"] });
  const rows = OTHER_SIX.map(notStarted);

  assert.deepEqual(
    rows.map((row) => row.context),
    OTHER_SIX,
  );
  assert.deepEqual(
    checkpointRemainder(rows, HEAD),
    OTHER_SIX.map((context) => `required context ${context} is pending`),
  );
});

test("two started contexts and four that have not started give six rows, and only those four stay pending", () => {
  const collapsed = collapseContextRuns([
    started("lint", "pull_request", LINT_RUN_ID),
    started("unit", "push", UNIT_PUSH_RUN_ID),
    started("unit", "pull_request", UNIT_PULL_REQUEST_RUN_ID),
  ]);
  assert.deepEqual(collapsed.problems, []);
  const pending = OTHER_SIX.filter((context) => !STARTED.includes(context)).map(notStarted);
  const rows = [...collapsed.rows, ...pending];

  assert.deepEqual(
    rows.map((row) => row.context),
    OTHER_SIX,
  );
  assert.equal(rows.find((row) => row.context === "unit").runId, UNIT_PULL_REQUEST_RUN_ID);
  assert.deepEqual(checkpointRemainder(rows, HEAD), [
    "required context integration is pending",
    "required context e2e is pending",
    "required context coverage is pending",
    "required context docs is pending",
  ]);
});

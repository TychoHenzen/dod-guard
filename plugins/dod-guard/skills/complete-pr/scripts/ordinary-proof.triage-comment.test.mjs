// An ordinary-path pull request keeps its conflict triage record in a pull request comment
// (standards/conflict-triage.md, "Record"), so a pull request that carries one is still an ordinary ticket (#1447).
import assert from "node:assert/strict";
import { test } from "node:test";
import { HEAD, ISSUE, PULL, REPO } from "./lib/harness/closure-legacy-fake-gh.mjs";
import { ordinaryFixture } from "./lib/ordinary.test-support.mjs";
import { runCli } from "./ordinary-proof.mjs";

const ARGS = [`--repository=${REPO}`, `--pull=${PULL}`, `--head-sha=${HEAD}`];
const PULL_COMMENTS = `repos/${REPO}/issues/${PULL}/comments`;
const TRIAGE_COMMENT = { id: 9, body: "## Conflict triage\n\n- Base: `bbb`\n- Merge: none\n" };

// The shared fake answers the issue's comments only, so the pull request's own comments are served here.
function withPullComments(runner, comments) {
  return (args) => {
    if (args.some((arg) => String(arg).startsWith(PULL_COMMENTS))) {
      return { status: 0, stdout: JSON.stringify([comments]), stderr: "" };
    }
    return runner(args);
  };
}

test("a conflict triage comment on the pull request leaves the ticket ordinary", () => {
  const fx = ordinaryFixture();
  const runner = withPullComments(fx.runner, [TRIAGE_COMMENT]);
  const chunks = [];

  const status = runCli(ARGS, { runner, stdout: { write: (text) => chunks.push(text) }, stderr: { write: () => {} } });

  assert.equal(status, 0, chunks.join(""));
  assert.deepEqual(JSON.parse(chunks.join("")), { outcome: "ordinary", pull: PULL, issue: ISSUE, headSha: HEAD });
});

// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { test } from "node:test";
import { HANDOFF_LIMITS } from "../../../lib/handoff-limits.mjs";
import { build, evidenceFor } from "./testing/handoff-build-harness.mjs";
import { BODY_TEXT, checkpointRows, run, withCheckpoint, withTempFile } from "./testing/handoff-proof-harness.mjs";

const SHA_LENGTH = 40;
const OLD_HEAD = "a".repeat(SHA_LENGTH);
const VERIFICATION_HEADING = /^## Verification$/m;

// The #904 body with these lines added at the top of its Verification section.
const bodyWith = (...added) => BODY_TEXT.replace(VERIFICATION_HEADING, ["## Verification", "", ...added].join("\n"));

// The exit code and stderr are compared too, so a refused build shows its reason in the diff.
async function remainderOf(body, evidence = evidenceFor(), previous = null) {
  const { code, out, err } = await build(evidence, body, previous);
  return { code, err, remainder: out.split("\n").find((line) => line.startsWith("Remainder:")) };
}

const built = (remainder) => ({ code: 0, err: "", remainder });

function failedR2() {
  const evidence = evidenceFor();
  evidence.rows.R2.status = "failed";
  return evidence;
}

test("names a pending exact-head CI check instead of none when every row passes", async () => {
  const body = bodyWith("Pending exact-head CI: ci.yml full=true dispatch on the branch head");
  const { code, out } = await build(evidenceFor(), body);
  assert.equal(code, 0);
  assert.ok(out.endsWith("\nRemainder: pending exact-head CI: ci.yml full=true dispatch on the branch head\n"), out);
});

test("lists each pending check after the open rows, in body order", async () => {
  const body = bodyWith("Pending exact-head CI: consumer suite", "- Pending exact-head CI: pull request CI run");
  assert.deepEqual(
    await remainderOf(body, failedR2()),
    built("Remainder: R2, pending exact-head CI: consumer suite, pending exact-head CI: pull request CI run"),
  );
});

test("puts the stale checkpoint note between the open rows and the pending checks", async () => {
  const previous = withCheckpoint("## Implementation handoff\n", checkpointRows(OLD_HEAD));
  assert.deepEqual(
    await remainderOf(bodyWith("- Pending exact-head CI: consumer suite"), failedR2(), previous),
    built(
      "Remainder: R2, preflight checkpoint is stale (rows bound to another head: 2), " +
        "pending exact-head CI: consumer suite",
    ),
  );
});

test("reads the check after the words refinement puts before the colon", async () => {
  const body = bodyWith(
    "- Pending exact-head CI, outside the acceptance matrix: every required check passes at the head.",
    "- Pending exact-head CI, not rows (`dod-guard:next-ticket`, Verify): build-test, plugin-config.",
  );
  assert.deepEqual(
    await remainderOf(body),
    built(
      "Remainder: pending exact-head CI: every required check passes at the head., " +
        "pending exact-head CI: build-test, plugin-config.",
    ),
  );
});

test("writes none when no pending line stands under Verification", async () => {
  const elsewhere = `${BODY_TEXT}\n## Notes\n\n- Pending exact-head CI: outside Verification\n`;
  const fenced = bodyWith("```text", "Pending exact-head CI: an example", "```");
  const mentioned = bodyWith("- The handoff names it as pending exact-head CI: see above.");
  const bodies = [BODY_TEXT, elsewhere, fenced, mentioned];
  const seen = await Promise.all(bodies.map((body) => remainderOf(body)));
  assert.deepEqual(
    seen,
    bodies.map(() => built("Remainder: none")),
  );
});

test("refuses pending checks over their limit in the build and in the refinement proof", async () => {
  const body = bodyWith(`- Pending exact-head CI: ${"c".repeat(HANDOFF_LIMITS.pendingCi)}`);
  const over = `over the ${HANDOFF_LIMITS.pendingCi}-character limit`;
  const { code, out, err } = await build(evidenceFor(), body);
  assert.equal(code, 1);
  assert.equal(out, "");
  assert.ok(err.includes(over), err);
  const proof = await withTempFile("body.md", body, (file) => run("refinement", `--body-file=${file}`));
  assert.ok(
    proof.json.remainder.some((entry) => entry.includes(over)),
    JSON.stringify(proof.json),
  );
});

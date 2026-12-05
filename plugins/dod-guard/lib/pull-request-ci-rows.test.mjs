// biome-ignore-all lint/correctness/noNodejsModules: node:test and node:assert are the test harness
import assert from "node:assert/strict";
import test from "node:test";
import { pullRequestCiRowRemainder } from "./pull-request-ci-rows.mjs";

const WHY = "which no run can supply before the draft pull request exists";
const FIX = 'move it out of the matrix to a "Pending exact-head CI" line under Verification';

const row = (expected, extra = {}) => ({ id: "R1", proof: "proof-1", expected, status: "pending", ...extra });
const flagged = (expected, extra) => pullRequestCiRowRemainder([row(expected, extra)]).length > 0;
const msg = (id, asks) => `planned acceptance row ${id} needs ${asks}, ${WHY}; ${FIX}`;

const PR_ONLY = [
  "the pull request's own CI run for the head concludes success",
  "the ci.yml run dispatched with full=true on the branch head concludes success",
  "all five required checks pass at the pushed head",
  "exact-head CI passes before review",
  "the PR checks are green",
  "gh workflow run ci.yml --ref codex/1 succeeds",
  "the CI run of the pull request concludes success",
  "CI on the draft PR is green",
  "the ci.yml run for a pull request concludes success",
  "the status checks on the PR pass",
  "the workflow run for this pull request concludes success",
  "no local run replaces the CI run on the head",
  "no CI run, only the required checks on the head count",
];
const LOCAL = [
  "node scripts/ci/validate-plugins.mjs exits 0",
  "npm run test:dod-guard-skills passes with every new test file listed",
  "node quality-pr-gate.mjs --base=<sha> --block-on=high exits 0 on the committed head",
  "the draft pull request body repeats every criterion",
  "ci.yml defines a build-test job that runs npm test",
  "ci.yml runs on pull request events",
  "the length check on the PR body passes",
  "no pull request CI run is needed",
  "without the pull request's own CI run",
  "not an exact-head CI run",
  "no pull request CI run for the head is needed",
  "without the pull request's own CI run for the head",
  "no CI run on the head is needed",
  "no CI run of the pull request is needed",
];

test("flags a row that only a pull request's CI can pass", () => {
  for (const text of PR_ONLY) {
    assert.equal(flagged(text), true, text);
  }
});

test("passes a check that runs before the pull request, including negated phrasings", () => {
  for (const text of LOCAL) {
    assert.equal(flagged(text), false, text);
  }
});

test("names the row and every ask", () => {
  assert.deepEqual(pullRequestCiRowRemainder([row("exact-head CI passes")]), [msg("R1", "an exact-head CI run")]);
  assert.deepEqual(pullRequestCiRowRemainder([row("the pull request's own CI run for the head concludes success")]), [
    msg("R1", "a pull request's CI run and a CI run on the head"),
  ]);
  assert.deepEqual(pullRequestCiRowRemainder([row("the CI run of the pull request concludes success")]), [
    msg("R1", "a pull request's CI run"),
  ]);
});

test("reads the proof, evidence, and aliased fields, and numbers a row without an id", () => {
  const byProof = { id: "R2", proof: "gh workflow run ci.yml", expected: "x", status: "pending" };
  const byEvidence = { id: "R3", proof: "proof-3", expected: "x", evidence: "the PR checks", status: "pending" };
  assert.equal(pullRequestCiRowRemainder([byProof]).length, 1);
  assert.equal(pullRequestCiRowRemainder([byEvidence]).length, 1);
  assert.deepEqual(pullRequestCiRowRemainder([{ proofAction: "full=true dispatch", status: "pending" }]), [
    msg("#1", "a workflow dispatch"),
  ]);
});

test("skips an inapplicable row and tolerates input that is not a row list", () => {
  assert.equal(flagged("exact-head CI", { status: "inapplicable" }), false);
  assert.equal(flagged("exact-head CI", { status: "not-applicable" }), false);
  assert.deepEqual(pullRequestCiRowRemainder([]), []);
  assert.deepEqual(pullRequestCiRowRemainder(undefined), []);
  assert.deepEqual(pullRequestCiRowRemainder("x"), []);
  assert.deepEqual(pullRequestCiRowRemainder([null, "exact-head CI"]), []);
});

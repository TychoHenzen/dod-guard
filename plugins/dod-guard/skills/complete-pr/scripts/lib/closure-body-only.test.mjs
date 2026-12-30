import assert from "node:assert/strict";
import test from "node:test";
import { applyClosures } from "./closure-apply.mjs";
import { planClosures } from "./closure-plan.mjs";
import { BODY, CRITERION, fixture, NUMBER, runnerFor } from "./harness/closure-body-only-fixture.mjs";
import { item } from "./harness/closure-entries.mjs";
import { mutating } from "./harness/closure-fake-calls.mjs";
import { fakeGitHub } from "./harness/closure-fake-github.mjs";

test("explicit body-only evidence closes, reads back, then sets Done", () => {
  const { snapshot, evidence } = fixture();
  const github = fakeGitHub(snapshot);
  const plan = planClosures(snapshot, { bodyOnly: evidence });
  assert.equal(plan.closes[0].rule, "body-only");
  assert.deepEqual(planClosures(snapshot).closes, []);
  const out = applyClosures(snapshot, { bodyOnly: evidence, runner: runnerFor(github) });
  assert.deepEqual(out.applied, [NUMBER]);
  assert.deepEqual(
    out.steps.map(({ step }) => step),
    ["read", "comment", "close", "readback", "project-status"],
  );
  const closed = github.state.issues.get(NUMBER);
  assert.equal(closed.body, BODY);
  assert.equal(closed.state_reason, "completed");
  assert.equal(github.state.statuses.get(`PVTI_${NUMBER}`), "Done");
  snapshot.issues = [closed];
  snapshot.items = [item(NUMBER, "Done")];
  assert.deepEqual(planClosures(snapshot).reports, []);
});

test("wrong evidence, body, criterion, linked PR or missing proof makes no writes", () => {
  const cases = [
    ({ evidence }) => {
      evidence.bodySha256 = "0".repeat(64);
    },
    ({ evidence }) => {
      evidence.criteria = [];
    },
    ({ evidence }) => {
      evidence.criteria[0].excerpts = [CRITERION];
    },
    ({ evidence }) => {
      evidence.scopeExcerpt = "invented body-only scope";
    },
    ({ snapshot }) => {
      snapshot.issues[0].body += "\nChanged";
    },
    ({ snapshot }) => {
      snapshot.items = [item(NUMBER, "In Progress", { linked: [88] })];
    },
  ];
  for (const change of cases) {
    const f = fixture();
    change(f);
    const github = fakeGitHub(f.snapshot);
    const out = applyClosures(f.snapshot, { bodyOnly: f.evidence, runner: runnerFor(github) });
    assert.deepEqual(out.applied, []);
    assert.deepEqual(github.calls.filter(mutating), []);
  }
});

test("live acceptance/body change before and after the comment fails closed", () => {
  for (const when of ["before", "after-comment"]) {
    const { snapshot, evidence } = fixture();
    const github = fakeGitHub(snapshot);
    const target = github.state.issues.get(NUMBER);
    if (when === "before") target.body += "\nChanged";
    const runner = runnerFor(github, (args) => {
      if (when === "after-comment" && args.includes("POST")) target.body += "\nChanged";
    });
    assert.throws(
      () => applyClosures(snapshot, { bodyOnly: evidence, runner }),
      /no longer verifies body-only acceptance/,
    );
    assert.equal(target.state, "open");
    assert.equal(github.state.statuses.get(`PVTI_${NUMBER}`), "In Progress");
    assert.equal(github.calls.filter(mutating).length, when === "before" ? 0 : 1);
  }
});

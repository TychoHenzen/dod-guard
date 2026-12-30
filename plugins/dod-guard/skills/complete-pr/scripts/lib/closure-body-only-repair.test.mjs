import assert from "node:assert/strict";
import test from "node:test";
import { applyClosures } from "./closure-apply.mjs";
import { ENTRY, fixture, NUMBER, runnerFor } from "./harness/closure-body-only-fixture.mjs";
import { REPOSITORY } from "./harness/closure-deliveries.mjs";
import { mutating } from "./harness/closure-fake-calls.mjs";
import { fakeGitHub } from "./harness/closure-fake-github.mjs";

test("failed close never sets Done; valid closed record repairs Done without duplicate comment", () => {
  const { snapshot, evidence } = fixture();
  const github = fakeGitHub(snapshot, { ignoreClose: true });
  assert.throws(() => applyClosures(snapshot, { bodyOnly: evidence, runner: runnerFor(github) }), /readback disagrees/);
  assert.equal(github.state.statuses.get(`PVTI_${NUMBER}`), "In Progress");
  const target = github.state.issues.get(NUMBER);
  assert.equal(target.comments.length, 1);
  github.state.ignoreClose = false;
  snapshot.issues = [structuredClone(target)];
  applyClosures(snapshot, { bodyOnly: evidence, runner: runnerFor(github) });
  assert.equal(target.comments.length, 1);
  snapshot.issues = [structuredClone(target)];
  github.state.statuses.set(`PVTI_${NUMBER}`, "In Progress");
  const out = applyClosures(snapshot, { runner: runnerFor(github) });
  assert.deepEqual(out.repaired, [NUMBER]);
  assert.equal(target.comments.length, 1);
  assert.equal(github.state.statuses.get(`PVTI_${NUMBER}`), "Done");
});

test("body or acceptance record drift after close never writes Project Done, including repair", () => {
  for (const drift of ["body", "record"]) {
    const { snapshot, evidence } = fixture();
    const github = fakeGitHub(snapshot);
    const target = github.state.issues.get(NUMBER);
    const runner = runnerFor(github, (args) => {
      if (!args.includes("state=closed")) return;
      if (drift === "body") target.body += "\nChanged after close";
      else target.comments[0].body = target.comments[0].body.replace(ENTRY, "changed evidence");
    });
    assert.throws(
      () => applyClosures(snapshot, { bodyOnly: evidence, runner }),
      /no longer verifies body-only acceptance/,
    );
    assert.equal(target.state, "closed");
    assert.equal(github.state.statuses.get(`PVTI_${NUMBER}`), "In Progress");
    snapshot.issues = [structuredClone(target)];
    const out = applyClosures(snapshot, { runner: runnerFor(github) });
    assert.deepEqual(out.repaired, []);
    assert.equal(out.plan.reports[0].kind, "unverified-closed");
  }
});

test("snapshot-only proof cannot override a live newly added child or blocker", () => {
  const { snapshot, evidence } = fixture();
  const github = fakeGitHub(snapshot);
  const fake = runnerFor(github);
  const runner = (args) => {
    const result = fake(args);
    if (args[0] === "api" && args[1] === `repos/${REPOSITORY}/issues/${NUMBER}`) {
      const object = JSON.parse(result.stdout);
      result.stdout = JSON.stringify({ ...object, sub_issues_summary: { total: 1 } });
    }
    return result;
  };
  assert.throws(
    () => applyClosures(snapshot, { bodyOnly: evidence, runner }),
    /no longer verifies body-only acceptance/,
  );
  assert.deepEqual(github.calls.filter(mutating), []);
});

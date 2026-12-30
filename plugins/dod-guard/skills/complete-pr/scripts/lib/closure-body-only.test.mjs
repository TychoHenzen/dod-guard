import assert from "node:assert/strict";
import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { applyClosures } from "./closure-apply.mjs";
import { COMMANDS } from "./closure-commands.mjs";
import { planClosures } from "./closure-plan.mjs";
import { BODY, CRITERION, ENTRY, NUMBER, fixture, runnerFor } from "./harness/closure-body-only-fixture.mjs";
import { REPOSITORY } from "./harness/closure-deliveries.mjs";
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

test("explicit CLI evidence file rejects null and does not fall through to ordinary closures", (t) => {
  const { snapshot, evidence } = fixture();
  const github = fakeGitHub(snapshot);
  const dir = mkdtempSync(join(tmpdir(), "body-closure-cli-"));
  const snapshotFile = join(dir, "snapshot.json");
  const proofFile = join(dir, "proof.json");
  t.after(() => {
    unlinkSync(snapshotFile);
    unlinkSync(proofFile);
    rmdirSync(dir);
  });
  writeFileSync(snapshotFile, JSON.stringify(snapshot));
  writeFileSync(proofFile, "null");
  const args = { snapshot: snapshotFile, "body-evidence": proofFile };
  assert.throws(() => COMMANDS.apply(args, runnerFor(github)), /not a body-only object/);
  assert.deepEqual(github.calls, []);
  writeFileSync(proofFile, JSON.stringify(evidence));
  assert.equal(COMMANDS.plan({ ...args, hierarchy: NUMBER }), false);
  assert.deepEqual(
    COMMANDS.plan(args).closes.map(({ issue }) => issue),
    [NUMBER],
  );
  const result = COMMANDS.apply(args, runnerFor(github));
  assert.deepEqual(result.applied, [NUMBER]);
});

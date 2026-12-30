import assert from "node:assert/strict";
import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { COMMANDS } from "./closure-commands.mjs";
import { fixture, NUMBER, runnerFor } from "./harness/closure-body-only-fixture.mjs";
import { fakeGitHub } from "./harness/closure-fake-github.mjs";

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

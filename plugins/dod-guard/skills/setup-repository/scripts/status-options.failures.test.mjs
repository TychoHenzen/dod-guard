// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { linkedProjectNode } from "../../complete-pr/scripts/lib/closure-snapshot.test-support.mjs";
import { failed } from "../../complete-pr/scripts/lib/fixtures/rest-shapes.mjs";
import { DEFAULTS, fakeGitHub, REPOSITORY, sync } from "./fixtures/status-options-github.mjs";

const REFUSALS = [
  [{ project: linkedProjectNode(15, { itemCount: 2 }) }, /Project has 2 items/u],
  [{ project: linkedProjectNode(15, { typename: "Organization" }) }, /is not a User \(Organization\)/u],
  [{ options: [...DEFAULTS, ["x1", "Blocked"]] }, /Blocked is not a workflow status/u],
];

for (const [overrides, reason] of REFUSALS) {
  test(`a Project that ${reason} is refused with no write`, () => {
    const github = fakeGitHub(overrides);
    const { code, report } = sync(github);
    assert.equal(code, 1);
    assert.equal(report.outcome, "refused");
    assert.equal(report.repository, REPOSITORY);
    assert.match(report.reason, reason);
    assert.equal(github.state.writes.length, 0);
  });
}

test("a write that fails and changes nothing stops with both the write and the readback", () => {
  const github = fakeGitHub({
    writeApplies: false,
    writeResult: failed("gh: Could not resolve to a node with the global id of 'PVTSSF_status'"),
  });
  const { code, report, stderr } = sync(github);
  assert.equal(code, 2);
  assert.equal(report, null);
  assert.match(stderr, /write failed: gh: Could not resolve .*; readback: expected one Backlog option, found 0/u);
  assert.equal(github.state.writes.length, 1);
  assert.equal(github.state.fieldReads, 2);
});

test("a write that drops the kept option ids stops on the readback", () => {
  const { code, stderr } = sync(fakeGitHub({ keepIds: false }));
  assert.equal(code, 2);
  assert.match(stderr, /readback: kept option t1 is missing; kept option p1 is missing; kept option d1 is missing/u);
});

test("a failed fields read stops before any write", () => {
  const github = fakeGitHub({ failFields: true });
  const { code, stderr } = sync(github);
  assert.equal(code, 2);
  assert.match(stderr, /^status-options failed: gh: HTTP 502/u);
  assert.equal(github.state.writes.length, 0);
});

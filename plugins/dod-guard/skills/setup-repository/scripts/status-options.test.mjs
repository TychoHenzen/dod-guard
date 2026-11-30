// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { isStatusOptionsWrite } from "../../../lib/status-options-write.mjs";
import { failed } from "../../complete-pr/scripts/lib/fixtures/rest-shapes.mjs";
import { DEFAULTS, FIELD_ID, fakeGitHub, REPOSITORY, runAgainst, sync } from "./fixtures/status-options-github.mjs";

const sent = (request) => JSON.parse(request.input).variables.options.map(({ id, name }) => [id, name]);
const names = (report) => report.options.map(({ name }) => name);
const USAGE = /^usage: status-options\.mjs --repository=<owner\/name>/u;

test("a new Project's defaults get one write that adds Backlog and keeps the three ids", () => {
  const github = fakeGitHub();
  const { code, report } = sync(github);
  assert.equal(code, 0);
  assert.equal(github.state.writes.length, 1);
  assert.equal(isStatusOptionsWrite(github.state.writes[0]), true);
  assert.deepEqual(sent(github.state.writes[0]), [[undefined, "Backlog"], ...DEFAULTS]);
  assert.equal(report.outcome, "updated");
  assert.deepEqual(report.project, { ownerLogin: "TychoHenzen", number: 15, title: "Project 15" });
  assert.equal(report.statusFieldId, FIELD_ID);
  assert.deepEqual(
    report.options.map(({ id, name }) => [id, name]),
    [["new0", "Backlog"], ...DEFAULTS],
  );
  assert.equal(github.state.fieldReads, 2);
});

test("a Project that already has all four statuses is left alone", () => {
  const github = fakeGitHub({ options: [["b1", "Backlog"], ...DEFAULTS] });
  const { code, report } = sync(github);
  assert.equal(code, 0);
  assert.equal(report.outcome, "unchanged");
  assert.deepEqual(names(report), ["Backlog", "Todo", "In Progress", "Done"]);
  assert.equal(github.state.writes.length, 0);
  assert.equal(github.state.fieldReads, 2);
});

test("a failed write whose readback shows the four options still reports updated", () => {
  const github = fakeGitHub({ writeResult: failed("gh: HTTP 502") });
  const { code, report } = sync(github);
  assert.equal(code, 0);
  assert.equal(report.outcome, "updated");
  assert.equal(github.state.writes.length, 1);
});

for (const argv of [[], ["--repository=bad"], [`--repository=${REPOSITORY}`, "--extra=1"], [`--repo=${REPOSITORY}`]]) {
  test(`arguments ${JSON.stringify(argv)} print usage and touch nothing`, () => {
    const github = fakeGitHub();
    const { code, stderr } = runAgainst(argv, github);
    assert.equal(code, 2);
    assert.match(stderr, USAGE);
    assert.equal(github.state.fieldReads + github.state.writes.length, 0);
  });
}

// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { WORKFLOW_STATUSES } from "../../../lib/status-options-write.mjs";
import { planStatusOptions, readbackProblems } from "./status-options-plan.mjs";

const project = (overrides = {}) => ({ ownerLogin: "TychoHenzen", ownerType: "User", itemCount: 0, ...overrides });
const option = (id, name) => ({ id, name: { raw: name, html: name } });
const statusField = (options, overrides = {}) => ({
  id: 7,
  node_id: "PVTSSF_status",
  name: "Status",
  data_type: "single_select",
  options,
  ...overrides,
});
const titleField = { id: 1, node_id: "PVTF_title", name: "Title", data_type: "title" };
const DEFAULT_OPTIONS = [option("t1", "Todo"), option("p1", "In Progress"), option("d1", "Done")];
const plan = (overrides, options = DEFAULT_OPTIONS, fieldOverrides = {}) =>
  planStatusOptions(project(overrides), [titleField, statusField(options, fieldOverrides)]);

test("a new Project's default Status gets one write that keeps its three option ids", () => {
  const result = plan();
  assert.equal(result.action, "write");
  assert.equal(result.fieldId, "PVTSSF_status");
  assert.deepEqual(result.keptIds, ["t1", "p1", "d1"]);
  assert.deepEqual(result.options, [
    { ...WORKFLOW_STATUSES[0] },
    { id: "t1", ...WORKFLOW_STATUSES[1] },
    { id: "p1", ...WORKFLOW_STATUSES[2] },
    { id: "d1", ...WORKFLOW_STATUSES[3] },
  ]);
});

test("all four statuses present, in any order or case, means no write", () => {
  const options = [option("d1", "done"), option("b1", " Backlog "), option("p1", "In Progress"), option("t1", "TODO")];
  const result = plan({}, options, { name: "status" });
  assert.equal(result.action, "keep");
  assert.deepEqual(result.keptIds, ["d1", "b1", "p1", "t1"]);
});

test("refuses every Project and field it cannot change safely", () => {
  const cases = [
    [plan({ ownerType: "Organization", ownerLogin: "acme" }), /acme is not a User \(Organization\)/],
    [plan({ itemCount: 3 }), /Project has 3 items/],
    [plan({ itemCount: null }), /an unknown number of items/],
    [planStatusOptions(project(), [titleField]), /expected one Status field, found 0/],
    [planStatusOptions(project(), [statusField([]), statusField([], { id: 8 })]), /found 2/],
    [plan({}, DEFAULT_OPTIONS, { data_type: "text" }), /not a single-select/],
    [plan({}, [...DEFAULT_OPTIONS, option("x1", "Blocked")]), /Blocked is not a workflow status/],
    [plan({}, [...DEFAULT_OPTIONS, option("x2", "todo")]), /todo is a duplicate/],
    [plan({}, [...DEFAULT_OPTIONS, { id: "x3" }]), /x3 is not a workflow status/],
  ];
  for (const [result, reason] of cases) {
    assert.equal(result.action, "refuse");
    assert.match(result.reason, reason);
  }
});

test("a readback holds only with each workflow status once and every kept id", () => {
  const read = [
    { id: "b9", name: "Backlog" },
    { id: "t1", name: "Todo" },
    { id: "p1", name: "In Progress" },
    { id: "d1", name: "Done" },
  ];
  const kept = ["t1", "p1", "d1"];
  assert.deepEqual(readbackProblems(read, kept), []);
  const loose = [
    { id: "b9", name: "backlog" },
    { id: "t1", name: "TODO" },
    { id: "p1", name: " in progress " },
    { id: "d1", name: "Done" },
  ];
  assert.deepEqual(readbackProblems(loose, kept), []);
  assert.deepEqual(readbackProblems(read.slice(1), kept), [
    "expected one Backlog option, found 0",
    "expected 4 options, found 3",
  ]);
  assert.deepEqual(readbackProblems([...read, { id: "x", name: "Blocked" }], []), ["expected 4 options, found 5"]);
  assert.deepEqual(readbackProblems(read, ["t1", "p0"]), ["kept option p0 is missing"]);
});

// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { isLinkedProjectRead } from "./linked-project-read.mjs";
import { isStatusOptionsWrite, statusOptionsWriteRequest, WORKFLOW_STATUSES } from "./status-options-write.mjs";

const FIELD_ID = "PVTSSF_status";
const plain = () => WORKFLOW_STATUSES.map((status) => ({ ...status }));
const kept = () => plain().map((option, index) => (index === 0 ? option : { id: `opt${index}`, ...option }));

function viaBody(change) {
  const { args, input } = statusOptionsWriteRequest(FIELD_ID, kept());
  const body = JSON.parse(input);
  change(body);
  return { args, input: JSON.stringify(body) };
}

const REJECTED = [
  ["undefined", () => undefined],
  ["rest-style args", () => ({ args: ["api", "graphql", "-f", "query=mutation"], input: "" })],
  ["args plus --jq", () => ({ ...viaBody(() => {}), args: ["api", "graphql", "--input", "-", "--jq", "."] })],
  ["unparseable input", () => ({ ...viaBody(() => {}), input: "{" })],
  ["renamed mutation", () => viaBody((b) => (b.query = b.query.replace("update", "delete")))],
  ["a query instead of the mutation", () => viaBody((b) => (b.query = "query { viewer { login } }"))],
  ["extra body key", () => viaBody((b) => (b.operationName = "x"))],
  ["extra variable", () => viaBody((b) => (b.variables.projectId = "PVT_1"))],
  ["foreign field id", () => viaBody((b) => (b.variables.fieldId = "PVTF_title"))],
  ["three options", () => viaBody((b) => b.variables.options.pop())],
  ["reversed options", () => viaBody((b) => b.variables.options.reverse())],
  ["wrong color", () => viaBody((b) => (b.variables.options[0].color = "RED"))],
  ["extra option key", () => viaBody((b) => (b.variables.options[1].position = 1))],
  ["empty option id", () => viaBody((b) => (b.variables.options[1].id = ""))],
];

test("the workflow table holds the four statuses in board order with their colors and descriptions", () => {
  assert.deepEqual(
    WORKFLOW_STATUSES.map(({ name, color, description }) => [name, color, description]),
    [
      ["Backlog", "GRAY", "Captured, not yet refined"],
      ["Todo", "BLUE", "Refined and ready to implement"],
      ["In Progress", "YELLOW", "Being implemented"],
      ["Done", "GREEN", "Merged"],
    ],
  );
  assert.equal(Object.isFrozen(WORKFLOW_STATUSES), true);
  for (const entry of WORKFLOW_STATUSES) assert.equal(Object.isFrozen(entry), true);
});

test("the request sends the mutation and both variables as a JSON body on stdin", () => {
  const options = plain();
  const { args, input } = statusOptionsWriteRequest(FIELD_ID, options);
  assert.deepEqual(args, ["api", "graphql", "--input", "-"]);
  const body = JSON.parse(input);
  assert.match(
    body.query,
    /^mutation\(.*updateProjectV2Field\(input: \{ fieldId: \$fieldId, singleSelectOptions: \$options \}\)/u,
  );
  assert.deepEqual(body.variables, { fieldId: FIELD_ID, options });
});

test("admits the write with and without kept option ids", () => {
  assert.equal(isStatusOptionsWrite(statusOptionsWriteRequest(FIELD_ID, plain())), true);
  assert.equal(isStatusOptionsWrite(statusOptionsWriteRequest(FIELD_ID, kept())), true);
});

test("rejects any request that is not exactly the documented write", () => {
  for (const [label, build] of REJECTED) assert.equal(isStatusOptionsWrite(build()), false, label);
});

test("the write and the linked Project read never admit each other", () => {
  const write = statusOptionsWriteRequest(FIELD_ID, plain());
  assert.equal(isLinkedProjectRead(write.args), false);
  assert.equal(isLinkedProjectRead([...write.args, write.input]), false);
});

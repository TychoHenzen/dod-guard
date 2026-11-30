// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { statusOptionsWriteRequest, WORKFLOW_STATUSES } from "../../../lib/status-options-write.mjs";
import { createRecordingTransport } from "./lifecycle-fixture.mjs";

test("the lifecycle transport refuses the setup-only Status options write", () => {
  // The Status options write is an exception for setup-repository only; the lifecycle never makes it.
  const transport = createRecordingTransport();
  const request = statusOptionsWriteRequest(
    "PVTSSF_status",
    WORKFLOW_STATUSES.map((status) => ({ ...status })),
  );

  assert.throws(() => transport.commandRunner(request.args), /Forbidden routine GraphQL request/);
  assert.deepEqual(transport.transitions, []);
});

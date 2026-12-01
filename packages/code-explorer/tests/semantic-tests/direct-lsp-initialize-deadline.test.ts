import assert from "node:assert/strict";
import { it } from "node:test";
import * as directLsp from "../../src/semantic/direct-lsp/direct-lsp.js";
import {
  FakeProcess,
  Scheduler,
} from "../testing/direct-lsp/direct-lsp-test-support.js";

const { createDirectLspClient } = directLsp;

// A 10 ms request timeout shows initialize no longer uses the request cap.
function startSlowClient() {
  const process = new FakeProcess();
  const scheduler = new Scheduler();
  const client = createDirectLspClient({
    root_uri: "file:///frozen",
    capabilities: {},
    safe_initialization_options: {},
    request_timeout_ms: 10,
    scheduler,
  });
  return { process, scheduler, client, start: client.start(process) };
}

it("waits past the request timeout for a slow initialize", async () => {
  const { process, scheduler, client, start } = startSlowClient();
  scheduler.advance(19_999);
  assert.equal(client.status().state, "initializing");
  assert.equal(process.sent.length, 1);
  process.respond({ jsonrpc: "2.0", id: 1, result: { capabilities: {} } });
  await start;
  assert.equal(client.status().state, "ready");
});

it("times out an unanswered initialize at 20 seconds", async () => {
  const { process, scheduler, client, start } = startSlowClient();
  scheduler.advance(20_000);
  await assert.rejects(start, { code: "backend_timeout" });
  assert.deepEqual(process.sent[1], {
    jsonrpc: "2.0",
    method: "$/cancelRequest",
    params: { id: 1 },
  });
  assert.equal(client.status().state, "failed");
  assert.deepEqual(client.status().restart_delays_ms, [250]);
});

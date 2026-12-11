import assert from "node:assert/strict";
import { it } from "node:test";
import { createDirectLspClient } from "../../src/semantic/direct-lsp/direct-lsp.js";
import {
  FakeProcess,
  Scheduler,
  tick,
} from "../testing/direct-lsp/direct-lsp-test-support.js";

// The README promises 10 s. A 7 s answer timed out under the old 5 s cap.
const DEFAULT_TIMEOUT_MS = 10_000;
const SLOW_ANSWER_MS = 7000;

// No request_timeout_ms, so every request gets the default the code states.
async function readyWithDefaultTimeout() {
  const process = new FakeProcess();
  const scheduler = new Scheduler();
  const client = createDirectLspClient({
    root_uri: "file:///frozen",
    capabilities: {},
    safe_initialization_options: {},
    scheduler,
  });
  const start = client.start(process);
  const initialize = process.sent[0] as { id: number };
  process.respond({
    jsonrpc: "2.0",
    id: initialize.id,
    result: { capabilities: {} },
  });
  await start;
  return { process, scheduler, client };
}

it("returns an answer that arrives after 7 seconds", async () => {
  const { process, scheduler, client } = await readyWithDefaultTimeout();
  const pending = client.request("textDocument/references", {});
  const { id } = process.sent.at(-1) as { id: number };
  scheduler.advance(SLOW_ANSWER_MS);
  process.respond({ jsonrpc: "2.0", id, result: [{ uri: "file:///a.rs" }] });
  assert.deepEqual(await pending, [{ uri: "file:///a.rs" }]);
  assert.equal(client.status().state, "ready");
});

it("times out an unanswered request at 10 seconds", async () => {
  const { process, scheduler, client } = await readyWithDefaultTimeout();
  let settled = false;
  const pending = client.request("textDocument/definition", {});
  pending.then(
    () => {
      settled = true;
    },
    () => {
      settled = true;
    },
  );
  const { id } = process.sent.at(-1) as { id: number };
  scheduler.advance(DEFAULT_TIMEOUT_MS - 1);
  await tick();
  assert.equal(settled, false);
  scheduler.advance(1);
  await assert.rejects(pending, { code: "backend_timeout" });
  assert.deepEqual(process.sent.at(-1), {
    jsonrpc: "2.0",
    method: "$/cancelRequest",
    params: { id },
  });
});

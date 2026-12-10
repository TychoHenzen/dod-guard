import assert from "node:assert/strict";
import { it, mock } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { ErrorCode, McpError } from "@modelcontextprotocol/sdk/types.js";
import {
  readStartupTools,
  STARTUP_REQUEST_TIMEOUT_MS,
} from "./index-test-startup-client.js";

const SDK_DEFAULT_TIMEOUT_MS = 60_000;

// A server that accepts every message and never answers one.
function silentTransport(): Transport {
  const transport: Transport = {
    start: () => Promise.resolve(),
    send: () => Promise.resolve(),
    close: () => {
      transport.onclose?.();
      return Promise.resolve();
    },
  };
  return transport;
}

// setImmediate is left unmocked, so this lets pending promise work run
// between clock ticks.
function settle() {
  return new Promise((resolve) => setImmediate(resolve));
}

it(
  "waits past 60 s for a startup answer and still fails a server that " +
    "never answers",
  async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const client = new Client({ name: "code-explorer-test", version: "1" });
      let settled = false;
      const request = readStartupTools(client, silentTransport()).finally(
        () => {
          settled = true;
        },
      );
      await settle();
      mock.timers.tick(SDK_DEFAULT_TIMEOUT_MS + 1);
      await settle();
      assert.equal(settled, false);
      mock.timers.tick(STARTUP_REQUEST_TIMEOUT_MS - SDK_DEFAULT_TIMEOUT_MS);
      await assert.rejects(
        request,
        (error) =>
          error instanceof McpError && error.code === ErrorCode.RequestTimeout,
      );
    } finally {
      mock.timers.reset();
    }
  },
);

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { isolatedServerTransport } from "./index-test-stdio-client.js";

/**
 * Time one request to a freshly started server may take. On a loaded machine
 * initialize or tools/list has run past the SDK's 60 s default (#1054), so
 * each request gets three minutes. The bound stays finite, so a server that
 * never answers still fails the test.
 */
const STARTUP_REQUEST_TIMEOUT_MS = 180_000;
const startupRequestOptions = { timeout: STARTUP_REQUEST_TIMEOUT_MS };

/** Initializes `client` over `transport` and returns the tools it lists. */
async function readStartupTools(client: Client, transport: Transport) {
  await client.connect(transport, startupRequestOptions);
  return (await client.listTools(undefined, startupRequestOptions)).tools;
}

/**
 * Starts the compiled server in its own temp and discovery environment and
 * returns the tools it advertises.
 */
async function listStartupTools(
  clientName: string,
  extraArguments: readonly string[] = [],
) {
  const { transport, dispose } = isolatedServerTransport(
    "code-explorer-startup-",
    extraArguments,
  );
  const client = new Client({ name: clientName, version: "1.0.0" });
  try {
    return await readStartupTools(client, transport);
  } finally {
    await client.close().finally(dispose);
  }
}

export {
  listStartupTools,
  readStartupTools,
  STARTUP_REQUEST_TIMEOUT_MS,
  startupRequestOptions,
};

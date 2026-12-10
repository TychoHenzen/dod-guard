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
 * Starts the compiled server in its own temp and discovery environment, runs
 * `use` with a new client and the server's transport, and closes the client.
 */
async function withStartedServer<T>(
  clientName: string,
  extraArguments: readonly string[],
  use: (client: Client, transport: Transport) => Promise<T>,
) {
  const { transport, dispose } = isolatedServerTransport(
    "code-explorer-startup-",
    extraArguments,
  );
  const client = new Client({ name: clientName, version: "1.0.0" });
  try {
    return await use(client, transport);
  } finally {
    await client.close().finally(dispose);
  }
}

/** The tools a freshly started server advertises. */
function listStartupTools(
  clientName: string,
  extraArguments: readonly string[] = [],
) {
  return withStartedServer(clientName, extraArguments, readStartupTools);
}

/** Calls one tool with no arguments on a freshly started server. */
function callStartupTool(clientName: string, name: string) {
  return withStartedServer(clientName, [], async (client, transport) => {
    await client.connect(transport, startupRequestOptions);
    return client.callTool(
      { name, arguments: {} },
      undefined,
      startupRequestOptions,
    );
  });
}

export {
  callStartupTool,
  listStartupTools,
  readStartupTools,
  STARTUP_REQUEST_TIMEOUT_MS,
};

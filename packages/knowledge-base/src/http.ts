import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import process from "node:process";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { KnowledgeBase } from "./store.js";

const DEFAULT_HOST = "127.0.0.1";
const DEFAULT_PORT = 21_721;
const DEFAULT_PATH = "/mcp";
const DEFAULT_HEALTH_PATH = "/health";

export interface KnowledgeHttpOptions {
  host?: string;
  port?: number;
  path?: string;
  healthPath?: string;
  rootDir: string;
  createMcpServer: () => McpServer;
}

export interface RunningKnowledgeHttpServer {
  readonly host: string;
  readonly port: number;
  readonly path: string;
  readonly healthPath: string;
  close(): Promise<void>;
}

export interface KnowledgeHttpCliOptions {
  host: string;
  port: number;
  path: string;
  healthPath: string;
}

function loopback(host: string): string {
  const normalized = host.trim().toLowerCase();
  if (!["127.0.0.1", "::1", "localhost"].includes(normalized)) {
    throw new Error(`HTTP host must be loopback-only (127.0.0.1, ::1, or localhost): ${host}`);
  }
  return host.trim();
}

function port(value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > 65_535) {
    throw new Error(`HTTP port must be an integer between 0 and 65535: ${value}`);
  }
  return value;
}

function endpoint(value: string, name: string): string {
  const result = value.trim();
  if (!result.startsWith("/") || result.includes("?") || result.includes("#")) {
    throw new Error(`${name} must be an absolute URL path without a query or fragment: ${value}`);
  }
  return normalizeHttpPath(result);
}

export function normalizeHttpPath(value: string): string {
  let end = value.length;
  while (end > 1 && value.charCodeAt(end - 1) === 47) end -= 1;
  return value.slice(0, end);
}

function requestPath(request: IncomingMessage): string {
  return normalizeHttpPath(new URL(request.url ?? "/", "http://127.0.0.1").pathname);
}

function allowedHosts(port: number): string[] {
  return [`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`];
}

function allowedOrigins(port: number): string[] {
  return [`http://127.0.0.1:${port}`, `http://localhost:${port}`, `http://[::1]:${port}`];
}

function acceptsLoopbackRequest(request: IncomingMessage, port: number): boolean {
  const host = request.headers.host?.toLowerCase();
  if (!(host && allowedHosts(port).includes(host))) return false;
  const origin = request.headers.origin;
  return origin === undefined || allowedOrigins(port).includes(origin);
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  if (response.headersSent) return;
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

function listeningPort(server: Server): number {
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("knowledge-base HTTP server did not expose a listening address");
  return address.port;
}

async function closeHttpServer(server: Server): Promise<void> {
  if (!server.listening) return;
  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error && (error as NodeJS.ErrnoException).code !== "ERR_SERVER_NOT_RUNNING") reject(error);
      else resolve();
    });
    server.closeIdleConnections?.();
  });
}

export async function startKnowledgeBaseHttpServer(options: KnowledgeHttpOptions): Promise<RunningKnowledgeHttpServer> {
  const root = new KnowledgeBase(options.rootDir);
  await root.validate();

  const host = loopback(options.host ?? DEFAULT_HOST);
  const requestedPort = port(options.port ?? DEFAULT_PORT);
  const mcpPath = endpoint(options.path ?? DEFAULT_PATH, "HTTP MCP path");
  const healthPath = endpoint(options.healthPath ?? DEFAULT_HEALTH_PATH, "HTTP health path");
  const transports = new Set<StreamableHTTPServerTransport>();
  const server = createServer(async (request, response) => {
    const hostHeader = request.headers.host;
    if (!(hostHeader && acceptsLoopbackRequest(request, listeningPort(server)))) {
      sendJson(response, 403, { error: "forbidden", service: "knowledge-base" });
      return;
    }
    const path = requestPath(request);
    if (path === healthPath && request.method === "GET") {
      sendJson(response, 200, { service: "knowledge-base", status: "ready", endpoint: mcpPath, root: root.rootDir });
      return;
    }
    if (path !== mcpPath) {
      sendJson(response, 404, { error: "not_found", service: "knowledge-base" });
      return;
    }

    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableDnsRebindingProtection: true,
      allowedHosts: [hostHeader],
      allowedOrigins: allowedOrigins(listeningPort(server)),
    });
    let mcpServer: McpServer | undefined;
    transports.add(transport);
    try {
      mcpServer = options.createMcpServer();
      await mcpServer.connect(transport);
      await transport.handleRequest(request, response);
    } catch (error) {
      if (response.headersSent) {
        response.destroy(error instanceof Error ? error : undefined);
      } else {
        sendJson(response, 500, {
          jsonrpc: "2.0",
          error: {
            code: -32_603,
            message: `knowledge-base HTTP request failed: ${error instanceof Error ? error.message : String(error)}`,
          },
          id: null,
        });
      }
    } finally {
      transports.delete(transport);
      await transport.close().catch(() => undefined);
      if (mcpServer) await mcpServer.close().catch(() => undefined);
    }
  });
  try {
    await new Promise<void>((resolve, reject) => {
      const failed = (error: Error) => {
        server.off("listening", ready);
        reject(error);
      };
      const ready = () => {
        server.off("error", failed);
        resolve();
      };
      server.once("error", failed);
      server.once("listening", ready);
      server.listen(requestedPort, host);
    });
  } catch (error) {
    await closeHttpServer(server).catch(() => undefined);
    const code = error && typeof error === "object" && "code" in error ? ` (${String(error.code)})` : "";
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`failed to bind knowledge-base HTTP server on ${host}:${requestedPort}${code}: ${reason}`);
  }

  let closePromise: Promise<void> | undefined;
  return {
    host,
    port: listeningPort(server),
    path: mcpPath,
    healthPath,
    close: () => {
      closePromise ??= (async () => {
        await closeHttpServer(server);
        await Promise.all([...transports].map((transport) => transport.close().catch(() => undefined)));
      })();
      return closePromise;
    },
  };
}

const HTTP_OPTIONS = new Set(["--host", "--port", "--path", "--health-path"]);
const HTTP_ACCEPTED = [
  "accepted options: --host=HOST, --port=N, --path=PATH, --health-path=PATH",
  "(a space instead of = also works, as in --port N)",
].join(" ");

function splitOption(arg: string): { name: string; attached?: string } {
  const equals = arg.indexOf("=");
  return equals < 0 ? { name: arg } : { name: arg.slice(0, equals), attached: arg.slice(equals + 1) };
}

function checkedValue(name: string, value: string | undefined): string {
  if (value?.trim()) return value;
  const form = name === "--port" ? `${name}=N` : `${name}=VALUE`;
  throw new Error(`HTTP option ${name} has no value; write ${form} (${HTTP_ACCEPTED})`);
}

function followingValue(args: string[], index: number): string | undefined {
  const next = args[index + 1];
  return next?.startsWith("--") ? undefined : next;
}

// Every argument after --http must be a known option, so a typo stops the start instead of leaving the server on
// its default port without a word.
function readHttpOptions(args: string[]): Map<string, string> {
  const found = new Map<string, string>();
  for (let index = 0; index < args.length; index += 1) {
    const { name, attached } = splitOption(args[index] ?? "");
    if (!HTTP_OPTIONS.has(name)) throw new Error(`unknown HTTP argument ${args[index]}; ${HTTP_ACCEPTED}`);
    const value = checkedValue(name, attached ?? followingValue(args, index));
    if (attached === undefined) index += 1;
    // ASSUMPTION: a repeated option keeps its first value, as the old reader did.
    if (!found.has(name)) found.set(name, value);
  }
  return found;
}

function configured(
  options: Map<string, string>,
  name: string,
  environment: string,
  env: NodeJS.ProcessEnv,
): string | undefined {
  return options.get(name) ?? env[environment];
}

function configuredPort(value: string | undefined): number {
  if (value === undefined || value.trim().length === 0) return DEFAULT_PORT;
  return port(Number(value));
}

export function parseKnowledgeHttpCliOptions(
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
): KnowledgeHttpCliOptions {
  const options = readHttpOptions(args);
  return {
    host: configured(options, "--host", "MCP_HOST_BIND_HOST", env) ?? DEFAULT_HOST,
    port: configuredPort(configured(options, "--port", "MCP_HOST_PORT", env)),
    path: configured(options, "--path", "MCP_HOST_PATH", env) ?? DEFAULT_PATH,
    healthPath: configured(options, "--health-path", "MCP_HOST_HEALTH_PATH", env) ?? DEFAULT_HEALTH_PATH,
  };
}

export function installKnowledgeHttpSignals(
  running: Pick<RunningKnowledgeHttpServer, "close">,
  processLike: Pick<NodeJS.Process, "on" | "off"> = process,
): () => void {
  let closing = false;
  const shutdown = () => {
    if (closing) return;
    closing = true;
    void running.close().catch((error) => {
      process.stderr.write(
        `knowledge-base HTTP shutdown failed: ${error instanceof Error ? error.message : String(error)}\n`,
      );
      process.exitCode = 1;
    });
  };
  processLike.on("SIGINT", shutdown);
  processLike.on("SIGTERM", shutdown);
  return () => {
    processLike.off("SIGINT", shutdown);
    processLike.off("SIGTERM", shutdown);
  };
}

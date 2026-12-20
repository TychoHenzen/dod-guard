import assert from "node:assert/strict";
import { test } from "node:test";
import { runQualityGuardCli } from "../../src/cli-entrypoint.js";
import { parseHttpCliOptions } from "../../src/http.js";

const SPACED_OPTIONS = [
  "--port",
  "8000",
  "--host",
  "localhost",
  "--path",
  "/tools",
  "--health-path",
  "/alive",
];

test("E1: a port written after a space is used", () => {
  assert.equal(parseHttpCliOptions(["--port", "8000"], {}).port, 8000);
});

test("E1: the HTTP start reports the typed port", async () => {
  const started: Array<{ port: number }> = [];
  const written: string[] = [];
  const originalWrite = process.stderr.write;
  process.stderr.write = ((chunk: string | Uint8Array) => {
    written.push(chunk.toString());
    return true;
  }) as typeof process.stderr.write;
  try {
    await runQualityGuardCli(["--http", "--port", "8000"], {
      createServer: () => {
        throw new Error("HTTP mode must not start stdio");
      },
      startHttp: async (options = {}) => {
        const running = {
          host: options.host ?? "",
          port: options.port ?? 0,
          path: options.path ?? "",
          healthPath: options.healthPath ?? "",
          close: async () => undefined,
        };
        started.push(running);
        return running;
      },
    });
  } finally {
    process.stderr.write = originalWrite;
  }
  assert.equal(started[0]?.port, 8000);
  assert.ok(
    written.some((line) =>
      line.includes("quality-guard HTTP ready at http://127.0.0.1:8000/mcp"),
    ),
  );
});

test("E2: host, path and health path also accept a space", () => {
  assert.deepEqual(parseHttpCliOptions(SPACED_OPTIONS, {}), {
    host: "localhost",
    port: 8000,
    path: "/tools",
    healthPath: "/alive",
  });
  assert.deepEqual(
    parseHttpCliOptions(
      ["--port=8000", "--host", "localhost", "--path", "/tools"],
      {},
    ),
    {
      host: "localhost",
      port: 8000,
      path: "/tools",
      healthPath: "/health",
    },
  );
});

test("E3: an unknown argument names itself and shows --port=N", () => {
  assert.throws(
    () => parseHttpCliOptions(["--prot=8000"], {}),
    (error: Error) =>
      error.message.includes("--prot=8000") &&
      error.message.includes("--port=N"),
  );
  assert.throws(
    () => parseHttpCliOptions(["8000"], {}),
    /unknown HTTP argument 8000/,
  );
  assert.throws(
    () => parseHttpCliOptions(["--port=8000", "--bogus"], {}),
    /--bogus/,
  );
});

test("E3: the HTTP start refuses an unknown argument without starting", async () => {
  await assert.rejects(
    runQualityGuardCli(["--http", "--prot=8000"], {
      createServer: () => {
        throw new Error("unused");
      },
      startHttp: async () => {
        throw new Error("the server must not start");
      },
    }),
    /--prot=8000.*--port=N/,
  );
});

test("E4: a port option with no number is refused", () => {
  for (const args of [
    ["--port"],
    ["--port="],
    ["--port", "--host=localhost"],
    ["--host=localhost", "--port"],
  ]) {
    assert.throws(
      () => parseHttpCliOptions(args, {}),
      /--port has no value; write --port=N/,
      args.join(" "),
    );
  }
});

test("E4: a missing value is refused for every option", () => {
  for (const name of ["--host", "--path", "--health-path"]) {
    for (const args of [[name], [`${name}=`], [name, "--port=1"]]) {
      assert.throws(
        () => parseHttpCliOptions(args, {}),
        new RegExp(`${name} has no value`),
      );
    }
  }
});

test("Keeps: --port=N, MCP_HOST_PORT and argument over environment", () => {
  assert.equal(parseHttpCliOptions(["--port=8123"], {}).port, 8123);
  assert.equal(parseHttpCliOptions([], { MCP_HOST_PORT: "8124" }).port, 8124);
  assert.equal(
    parseHttpCliOptions(["--port", "8125"], { MCP_HOST_PORT: "8124" }).port,
    8125,
  );
  assert.equal(parseHttpCliOptions([], {}).port, 21_720);
});

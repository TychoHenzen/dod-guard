import assert from "node:assert/strict";
import { test } from "node:test";
import { runQualityGuardCli } from "../../src/cli-entrypoint.js";

function neverStdio(): never {
  throw new Error("HTTP mode must not start stdio");
}

async function captureStderr(action: () => Promise<void>): Promise<string> {
  const originalWrite = process.stderr.write;
  let output = "";
  process.stderr.write = ((chunk: string | Uint8Array) => {
    output += chunk.toString();
    return true;
  }) as typeof process.stderr.write;
  try {
    await action();
    return output;
  } finally {
    process.stderr.write = originalWrite;
  }
}

test("E1: the HTTP start reports the port typed after a space", async () => {
  const ports: Array<number | undefined> = [];
  const output = await captureStderr(() =>
    runQualityGuardCli(["--http", "--port", "8000"], {
      createServer: neverStdio,
      startHttp: async (options = {}) => {
        ports.push(options.port);
        return {
          host: options.host ?? "",
          port: options.port ?? 0,
          path: options.path ?? "",
          healthPath: options.healthPath ?? "",
          close: async () => undefined,
        };
      },
    }),
  );
  assert.deepEqual(ports, [8000]);
  assert.match(
    output,
    /quality-guard HTTP ready at http:\/\/127\.0\.0\.1:8000\/mcp/,
  );
});

test("E3: the HTTP start refuses an unknown argument without starting", async () => {
  await assert.rejects(
    runQualityGuardCli(["--http", "--prot=8000"], {
      createServer: neverStdio,
      startHttp: async () => {
        throw new Error("the server must not start");
      },
    }),
    /--prot=8000.*--port=N/,
  );
});

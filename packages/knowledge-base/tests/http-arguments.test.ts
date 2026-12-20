import assert from "node:assert/strict";
import { createServer } from "node:net";
import process from "node:process";
import { test } from "node:test";
import { parseKnowledgeHttpCliOptions } from "../src/http.js";
import { runKnowledgeBaseCli } from "../src/index.js";
import { syntheticStoreEntries } from "./synthetic-fixtures.js";
import { withSyntheticKnowledgeRoot } from "./test-support.js";

const SPACED_OPTIONS = ["--port", "8001", "--host", "localhost", "--path", "/tools", "--health-path", "/alive"];

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const address = probe.address();
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  assert.ok(address && typeof address === "object");
  return address.port;
}

test("E1: a port written after a space is used", () => {
  assert.equal(parseKnowledgeHttpCliOptions(["--port", "8001"], {}).port, 8001);
});

test("E1: the HTTP start listens on the typed port and reports it", async () => {
  await withSyntheticKnowledgeRoot(syntheticStoreEntries, async (root) => {
    const previousRoot = process.env.DOD_GUARD_KNOWLEDGE_BASE_DIR;
    process.env.DOD_GUARD_KNOWLEDGE_BASE_DIR = root;
    const typed = await freePort();
    const written: string[] = [];
    const originalWrite = process.stderr.write;
    process.stderr.write = ((chunk: string | Uint8Array) => {
      written.push(chunk.toString());
      return true;
    }) as typeof process.stderr.write;
    let running: Awaited<ReturnType<typeof runKnowledgeBaseCli>>;
    try {
      running = await runKnowledgeBaseCli(["--http", "--port", String(typed)]);
    } finally {
      process.stderr.write = originalWrite;
    }
    assert.ok(running);
    try {
      assert.equal(running.port, typed);
      assert.ok(written.some((line) => line.includes(`knowledge-base HTTP ready at http://127.0.0.1:${typed}/mcp`)));
      const health = await fetch(`http://127.0.0.1:${typed}/health`);
      assert.equal(health.status, 200);
    } finally {
      await running.close();
      if (previousRoot === undefined) delete process.env.DOD_GUARD_KNOWLEDGE_BASE_DIR;
      else process.env.DOD_GUARD_KNOWLEDGE_BASE_DIR = previousRoot;
    }
  });
});

test("E2: host, path and health path also accept a space", async () => {
  assert.deepEqual(parseKnowledgeHttpCliOptions(SPACED_OPTIONS, {}), {
    host: "localhost",
    port: 8001,
    path: "/tools",
    healthPath: "/alive",
  });
  await withSyntheticKnowledgeRoot(syntheticStoreEntries, async (root) => {
    const previousRoot = process.env.DOD_GUARD_KNOWLEDGE_BASE_DIR;
    process.env.DOD_GUARD_KNOWLEDGE_BASE_DIR = root;
    const typed = await freePort();
    const running = await runKnowledgeBaseCli([
      "--http",
      `--port=${typed}`,
      "--host",
      "localhost",
      "--path",
      "/tools",
      "--health-path",
      "/alive",
    ]);
    assert.ok(running);
    try {
      assert.equal(running.path, "/tools");
      const health = await fetch(`http://localhost:${typed}/alive`);
      assert.equal(health.status, 200);
      assert.equal(((await health.json()) as { status: string }).status, "ready");
    } finally {
      await running.close();
      if (previousRoot === undefined) delete process.env.DOD_GUARD_KNOWLEDGE_BASE_DIR;
      else process.env.DOD_GUARD_KNOWLEDGE_BASE_DIR = previousRoot;
    }
  });
});

test("E3: an unknown argument names itself and shows --port=N", () => {
  assert.throws(
    () => parseKnowledgeHttpCliOptions(["--prot=8000"], {}),
    (error: Error) => error.message.includes("--prot=8000") && error.message.includes("--port=N"),
  );
  assert.throws(() => parseKnowledgeHttpCliOptions(["8000"], {}), /unknown HTTP argument 8000/);
  assert.throws(() => parseKnowledgeHttpCliOptions(["--port=8000", "--bogus"], {}), /--bogus/);
});

test("E3: the HTTP start refuses an unknown argument without starting", async () => {
  await withSyntheticKnowledgeRoot(syntheticStoreEntries, async (root) => {
    const previousRoot = process.env.DOD_GUARD_KNOWLEDGE_BASE_DIR;
    process.env.DOD_GUARD_KNOWLEDGE_BASE_DIR = root;
    try {
      await assert.rejects(runKnowledgeBaseCli(["--http", "--prot=8000"]), /--prot=8000.*--port=N/);
    } finally {
      if (previousRoot === undefined) delete process.env.DOD_GUARD_KNOWLEDGE_BASE_DIR;
      else process.env.DOD_GUARD_KNOWLEDGE_BASE_DIR = previousRoot;
    }
  });
});

test("E4: a port option with no number is refused", () => {
  for (const args of [["--port"], ["--port="], ["--port", "--host=localhost"], ["--host=localhost", "--port"]]) {
    assert.throws(() => parseKnowledgeHttpCliOptions(args, {}), /--port has no value; write --port=N/, args.join(" "));
  }
});

test("E4: a missing value is refused for every option", () => {
  for (const name of ["--host", "--path", "--health-path"]) {
    for (const args of [[name], [`${name}=`], [name, "--port=1"]]) {
      assert.throws(() => parseKnowledgeHttpCliOptions(args, {}), new RegExp(`${name} has no value`));
    }
  }
});

test("Keeps: --port=N, MCP_HOST_PORT and argument over environment", () => {
  assert.equal(parseKnowledgeHttpCliOptions(["--port=8123"], {}).port, 8123);
  assert.equal(parseKnowledgeHttpCliOptions([], { MCP_HOST_PORT: "8124" }).port, 8124);
  assert.equal(parseKnowledgeHttpCliOptions(["--port", "8125"], { MCP_HOST_PORT: "8124" }).port, 8125);
  assert.equal(parseKnowledgeHttpCliOptions([], {}).port, 21_721);
});

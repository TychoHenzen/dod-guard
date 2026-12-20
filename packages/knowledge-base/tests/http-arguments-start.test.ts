import assert from "node:assert/strict";
import { createServer } from "node:net";
import process from "node:process";
import { mock, test } from "node:test";
import { runKnowledgeBaseCli } from "../src/index.js";
import { syntheticStoreEntries } from "./synthetic-fixtures.js";
import { withSyntheticKnowledgeRoot } from "./test-support.js";

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const address = probe.address();
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  assert.ok(address && typeof address === "object");
  return address.port;
}

async function withRootEnvironment<Result>(action: () => Promise<Result>): Promise<Result> {
  return withSyntheticKnowledgeRoot(syntheticStoreEntries, async (root) => {
    const saved = process.env;
    process.env = { ...saved, DOD_GUARD_KNOWLEDGE_BASE_DIR: root };
    try {
      return await action();
    } finally {
      process.env = saved;
    }
  });
}

test("E1: the HTTP start listens on the port typed after a space and reports it", () =>
  withRootEnvironment(async () => {
    const typed = await freePort();
    const write = mock.method(process.stderr, "write", () => true);
    const running = await runKnowledgeBaseCli(["--http", "--port", String(typed)]);
    const lines = write.mock.calls.map((call) => String(call.arguments[0]));
    write.mock.restore();
    assert.ok(running);
    try {
      assert.ok(lines.includes(`knowledge-base HTTP ready at http://127.0.0.1:${typed}/mcp\n`));
      assert.equal((await fetch(`http://127.0.0.1:${typed}/health`)).status, 200);
    } finally {
      await running.close();
    }
  }));

test("E2: a path and a health path written with a space take effect", () =>
  withRootEnvironment(async () => {
    const typed = await freePort();
    const args = ["--http", `--port=${typed}`, "--host", "localhost", "--path", "/tools", "--health-path", "/alive"];
    const running = await runKnowledgeBaseCli(args);
    assert.ok(running);
    try {
      assert.equal(running.path, "/tools");
      const health = await fetch(`http://localhost:${typed}/alive`);
      assert.equal(((await health.json()) as { status: string }).status, "ready");
    } finally {
      await running.close();
    }
  }));

test("E3: the HTTP start refuses an unknown argument without starting", () =>
  withRootEnvironment(() => assert.rejects(runKnowledgeBaseCli(["--http", "--prot=8000"]), /--prot=8000.*--port=N/)));

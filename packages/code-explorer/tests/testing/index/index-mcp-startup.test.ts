import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import process from "node:process";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer, toMcpToolResult } from "../../../src/index.js";
import {
  listStartupTools,
  STARTUP_REQUEST_TIMEOUT_MS,
} from "./index-test-startup-client.js";

const entryPoint = fileURLToPath(
  new URL("../../../src/index.js", import.meta.url),
);

it("completes initialize and tools/list through compiled process", async () => {
  const tools = await listStartupTools("code-explorer-test");
  assert.deepEqual(tools.map((tool) => tool.name).sort(), [
    "code_focus",
    "code_follow",
    "code_history",
    "code_search",
    "code_status",
  ]);
});

it("gives each advertised tool its own description", async () => {
  const descriptions = (
    await listStartupTools("code-explorer-metadata-test")
  ).map(({ description }) => description);
  assert.equal(new Set(descriptions).size, 5);
  assert.ok(
    descriptions.every((description) => description && description.length > 30),
  );
});

it(
  "returns success envelopes through structuredContent and matching JSON " +
    "text",
  async () => {
    const result = await createServer().call("code_status", {
      action: "start_session",
    });
    assert.equal("code" in result, false);
    const response = toMcpToolResult(result);
    assert.deepEqual(
      response.structuredContent,
      JSON.parse(response.content[0]?.text ?? ""),
    );
  },
);

it(
  "uses an explicit startup root and redacts invalid root paths in the " +
    "compiled child",
  async () => {
    const tools = await listStartupTools("code-explorer-test", [
      "--project-root",
      process.cwd(),
    ]);
    assert.equal(tools.length, 5);
    const invalid = spawnSync(
      process.execPath,
      [entryPoint, "--project-root", "missing-project-root"],
      { encoding: "utf8", timeout: STARTUP_REQUEST_TIMEOUT_MS },
    );
    assert.equal(invalid.status, 1);
    assert.match(invalid.stderr, /invalid_project_root:project_root/);
    assert.equal(invalid.stderr.includes("missing-project-root"), false);
  },
);

it("advertises exactly the five read-only navigation tools", async () => {
  const names = (await listStartupTools("code-explorer-test")).map(
    (tool) => tool.name,
  );
  assert.deepEqual(names.sort(), [
    "code_focus",
    "code_follow",
    "code_history",
    "code_search",
    "code_status",
  ]);
  assert.equal(
    names.some((name) => /rename|create|update|delete/.test(name)),
    false,
  );
});

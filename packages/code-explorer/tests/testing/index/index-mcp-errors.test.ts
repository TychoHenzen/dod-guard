import assert from "node:assert/strict";
import { it } from "node:test";
import { createServer } from "../../../src/index.js";
import { callStartupTool } from "./index-test-startup-client.js";

it(
  "returns a structured unknown-tool error without " + "changing state",
  async () => {
    const server = createServer();
    const before = server.state();
    const result = await server.call("rename", {});
    assert.deepEqual(result, {
      schema_version: 1,
      code: "unknown_tool",
      message: "unknown_tool",
      retryable: false,
    });
    assert.deepEqual(server.state(), before);
    const response = (await callStartupTool(
      "code-explorer-test",
      "rename",
    )) as {
      isError?: boolean;
      content: Array<{ text: string }>;
    };
    assert.equal(response.isError, true);
    assert.deepEqual(JSON.parse(response.content[0]?.text ?? ""), {
      schema_version: 1,
      code: "unknown_tool",
      message: "unknown_tool",
      retryable: false,
    });
  },
);

it(
  "returns error envelopes through structuredContent and matching JSON " +
    "text",
  async () => {
    const response = (await callStartupTool(
      "code-explorer-structured-error-test",
      "not_a_tool",
    )) as {
      isError?: boolean;
      structuredContent: unknown;
      content: Array<{ text: string }>;
    };
    assert.equal(response.isError, true);
    assert.deepEqual(
      response.structuredContent,
      JSON.parse(response.content[0]?.text ?? ""),
    );
  },
);

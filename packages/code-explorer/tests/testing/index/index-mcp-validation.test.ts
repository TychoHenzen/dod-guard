import assert from "node:assert/strict";
import { it } from "node:test";
import { createServer } from "../../../src/index.js";
import { listStartupTools } from "./index-test-startup-client.js";

it(
  "rejects unknown and action-mismatched fields before state " + "work",
  async () => {
    const server = createServer();
    const before = server.state();
    for (const [name, arguments_] of [
      ["code_search", { query: "helper", unexpected: true }],
      [
        "code_focus",
        {
          session_id: "session",
          request_id: "request",
          symbol_id: "symbol",
          limit: 1,
        },
      ],
      [
        "code_follow",
        {
          session_id: "session",
          request_id: "request",
          view_id: "view",
          handle: "handle",
          relation: "definition",
          extra: 1,
        },
      ],
      [
        "code_history",
        {
          session_id: "session",
          request_id: "request",
          action: "back",
          limit: 1,
        },
      ],
      ["code_status", { action: "status", session_id: "session" }],
      ["code_status", { action: "refresh", session_id: "session" }],
    ] as const) {
      const result = await server.call(name, arguments_);
      assert.deepEqual(result, {
        schema_version: 1,
        code: "invalid_request",
        message: "invalid_request",
        retryable: false,
      });
    }
    assert.deepEqual(server.state(), before);
  },
);

interface ActionVariants {
  oneOf: Array<{
    properties: Record<string, unknown>;
    required: string[];
    additionalProperties: boolean;
  }>;
}

it("advertises closed action variants for history and status", async () => {
  const tools = new Map(
    (await listStartupTools("code-explorer-test")).map((tool) => [
      tool.name,
      tool.inputSchema as unknown as ActionVariants,
    ]),
  );
  const history = tools.get("code_history")?.oneOf;
  const status = tools.get("code_status")?.oneOf;
  assert.equal(history?.length, 2);
  assert.equal("limit" in (history?.[0]?.properties ?? {}), false);
  assert.equal(
    history?.every((branch) => branch.additionalProperties === false),
    true,
  );
  assert.equal(status?.length, 3);
  assert.equal("session_id" in (status?.[0]?.properties ?? {}), false);
  assert.equal("session_id" in (status?.[1]?.properties ?? {}), false);
  assert.deepEqual(status?.[2]?.required, [
    "action",
    "session_id",
    "request_id",
  ]);
  assert.equal(
    status?.every((branch) => branch.additionalProperties === false),
    true,
  );
});

// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { ITEM_IDS } from "./fixtures/project-status-data.mjs";
import { backlogRunner, writeOptions } from "./fixtures/project-status-write.mjs";
import { writeProjectStatusesWithFallback } from "./project-status.mjs";
import { createRunner } from "./project-status-fixtures.mjs";

const SECRET_PATTERN = /secret/;
const rateLimited = () => Object.assign(new Error("API rate limit exceeded"), { status: 429 });

async function runRateLimitFallback(failure) {
  const { calls, runner } = backlogRunner();
  const evidence = [];
  let primaryCalls = 0;
  const result = await writeProjectStatusesWithFallback({
    ...writeOptions({ itemIds: [ITEM_IDS[0]] }),
    commandRunner: runner,
    evidence,
    primaryMutation: () => {
      primaryCalls += 1;
      throw failure;
    },
  });
  return { result, primaryCalls, patches: calls.filter((args) => args.includes("PATCH")).length, evidence };
}

test("routes MCP rate-limit writes through guarded REST readback without duplicate PATCHes", async () => {
  const runs = await Promise.all(
    [
      rateLimited(),
      Object.assign(new Error("API rate limit exceeded token=secret"), {
        status: 403,
        headers: { "X-RateLimit-Reset": "1700000000" },
      }),
    ].map(runRateLimitFallback),
  );
  for (const { result, primaryCalls, patches, evidence } of runs) {
    assert.equal(result.transport, "rest");
    assert.equal(primaryCalls, 1);
    assert.equal(patches, 1);
    assert.deepEqual(result.value.mutations, [{ itemId: ITEM_IDS[0], status: "Done", changed: true }]);
    assert.equal(evidence[0].failure.category, "mcp_rate_limit");
    assert.doesNotMatch(evidence[0].failure.message, SECRET_PATTERN);
  }
});

test("sends no REST PATCH when the rate-limited MCP write already landed", async () => {
  const statuses = new Map([[ITEM_IDS[0], "Backlog"]]);
  const { calls, runner } = createRunner({ statuses });
  const result = await writeProjectStatusesWithFallback({
    ...writeOptions({ itemIds: [ITEM_IDS[0]] }),
    commandRunner: runner,
    primaryMutation: () => {
      statuses.set(ITEM_IDS[0], "Done");
      throw rateLimited();
    },
  });
  assert.equal(result.transport, "rest");
  assert.equal(calls.filter((args) => args.includes("PATCH")).length, 0);
});

test("rejects the REST fallback when the readback still shows Backlog", async () => {
  const statuses = new Map([[ITEM_IDS[0], "Backlog"]]);
  const { calls, runner } = createRunner({ statuses });
  const staleRunner = (args) => {
    const value = runner(args);
    if (args.includes("PATCH")) {
      statuses.set(ITEM_IDS[0], "Backlog");
    }
    return value;
  };
  await assert.rejects(
    writeProjectStatusesWithFallback({
      ...writeOptions({ itemIds: [ITEM_IDS[0]] }),
      commandRunner: staleRunner,
      primaryMutation: () => {
        throw rateLimited();
      },
    }),
    (error) => error.details.restFailure.message.includes("read back Backlog, expected Done"),
  );
  assert.equal(calls.filter((args) => args.includes("PATCH")).length, 1);
});

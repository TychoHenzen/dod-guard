// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { checkpointRemainder, staleCheckpointRows } from "./preflight-checkpoint.mjs";

const HEAD = "abc1234";
const OTHER = "deadbee";
const NOT_AN_OBJECT = 42;
const row = (context, state, headSha) => ({ context, state, headSha });
const contexts = (rows) => rows.map((item) => item.context);

test("returns the rows bound to another head", () => {
  const rows = [
    row("build-test", "present", OTHER),
    row("lint", "present", HEAD),
    row("quality-guard", "failed", OTHER),
  ];

  assert.deepEqual(contexts(staleCheckpointRows(rows, HEAD)), ["build-test", "quality-guard"]);
});

test("counts a row with no head and skips malformed rows", () => {
  const malformed = [NOT_AN_OBJECT, null, row("", "present", OTHER), row("b", "weird", OTHER)];
  const rows = [{ context: "a", state: "present" }, ...malformed];

  assert.deepEqual(contexts(staleCheckpointRows(rows, HEAD)), ["a"]);
});

test("returns nothing for no rows or rows at the head", () => {
  assert.deepEqual(staleCheckpointRows([], HEAD), []);
  assert.deepEqual(staleCheckpointRows([row("a", "failed", HEAD)], HEAD), []);
});

test("agrees with the remainder on which row is bound elsewhere", () => {
  const rows = [row("a", "present", OTHER), row("b", "failed", HEAD), { context: "c", state: "present" }];

  for (const r of rows) {
    assert.equal(
      checkpointRemainder([r], HEAD).some((l) => l.includes("is bound to")),
      staleCheckpointRows([r], HEAD).length === 1,
    );
  }
});

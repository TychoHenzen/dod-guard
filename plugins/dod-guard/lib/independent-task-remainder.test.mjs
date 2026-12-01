import assert from "node:assert/strict";
import test from "node:test";
import { independentTaskRemainder } from "./independent-task-remainder.mjs";

test("names each task marked independent that has no linked child", () => {
  const remainder = independentTaskRemainder([
    { id: "T1", independent: true },
    { id: " T2 ", independent: true, child: "  " },
    { id: "T3", independent: true, child: "search-flow" },
    { id: "T4", independent: false },
    { id: "T5" },
    { independent: true },
  ]);
  assert.deepEqual(remainder, [
    "T1 is marked independent but has no linked child issue",
    "T2 is marked independent but has no linked child issue",
    "task entry 6 is marked independent but has no linked child issue",
  ]);
});

test("reads nothing from a list that is not an array of task objects", () => {
  assert.deepEqual(independentTaskRemainder(null), []);
  assert.deepEqual(independentTaskRemainder([null, "T1", 3]), []);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  complexityOfFile,
  csFile,
  tsFile,
} from "./rules-file-fixtures.test.mjs";

// One C# method whose body holds one loop and nothing else that branches.
const csLoop = (loop) =>
  csFile(
    "src/Loader.cs",
    [
      "class Loader",
      "{",
      "    int Load(int[] items)",
      "    {",
      "        var total = 0;",
      `        ${loop} { total += 1; }`,
      "        return total;",
      "    }",
      "}",
    ].join("\n"),
  );

test("a C# foreach loop scores 2, the same as a for loop", () => {
  assert.equal(complexityOfFile(csLoop("foreach (var item in items)")), 2);
  assert.equal(
    complexityOfFile(csLoop("for (var i = 0; i < items.Length; i++)")),
    2,
  );
});

test("the word foreach outside C# adds no branch", () => {
  const code = "export function run(foreach: number) { return foreach; }";
  assert.equal(complexityOfFile(tsFile("src/run.ts", code)), 1);
});

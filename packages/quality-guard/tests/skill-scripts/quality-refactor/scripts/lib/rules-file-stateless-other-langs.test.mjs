import assert from "node:assert/strict";
import { test } from "node:test";
import { statelessNames, tsFile } from "./rules-file-fixtures.test.mjs";

// rules-file-fixtures.test.mjs has no C++ builder.
const cppFile = (rel, code) => ({ ...tsFile(rel, code), lang: "cpp" });

// Only C# skips the public methods of a type with a base list. Each method
// below is public, reads no state, and sits in a type that names an
// interface, so it still reports.
test("stateless-method: TypeScript implements is not a base list", () => {
  const code = [
    "class Spawner implements ISpawner {",
    "  private readonly seed = 1;",
    "  public offset(): number {",
    "    return 0.5;",
    "  }",
    "}",
  ].join("\n");
  assert.deepEqual(statelessNames(tsFile("src/spawner.ts", code)), ["offset"]);
});

// C++ writes its base list after a colon too, so only the language keeps
// this type from the skip.
test("stateless-method: a C++ colon base list is not a C# one", () => {
  const code = [
    "class Greeter : public IGreeter {",
    "public:",
    "  int Twice(int x) { return x * 2; }",
    "};",
  ].join("\n");
  assert.deepEqual(statelessNames(cppFile("src/greeter.cpp", code)), ["Twice"]);
});

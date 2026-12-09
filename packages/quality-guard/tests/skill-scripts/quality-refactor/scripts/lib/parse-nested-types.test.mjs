import assert from "node:assert/strict";
import { test } from "node:test";

const LIB = "../../../../../skills/quality-refactor/scripts/lib";
const { lineIndex } = await import(`${LIB}/offsets.mjs`);
const { findNestedTypes } = await import(`${LIB}/parse-nested-types.mjs`);
const { findTypes } = await import(`${LIB}/parse-types.mjs`);

const nested = (code, lang = "cs") =>
  findNestedTypes(code, lang, lineIndex(code));

test("a type declared in another type is found with its line", () => {
  const code = [
    "namespace Demo;",
    "public class Rig",
    "{",
    "    private sealed class Spawner(int seed) : ISpawner",
    "    {",
    "        public readonly record struct Pose(float Angle);",
    "    }",
    "    [Obsolete]",
    "    internal static partial class Helpers { }",
    "}",
  ].join("\n");
  assert.deepEqual(
    nested(code).map((type) => [type.name, type.line]),
    [
      ["Spawner", 4],
      ["Pose", 6],
      ["Helpers", 9],
    ],
  );
});

test("a top-level type is left to findTypes", () => {
  const code = "public class Rig { }\npublic enum Mode { A }";
  assert.deepEqual(nested(code), []);
  assert.deepEqual(
    findTypes(code, "cs", lineIndex(code)).map((type) => type.name),
    ["Rig", "Mode"],
  );
});

test("a constraint or a loop variable is not a type", () => {
  const code = [
    "public class Rig",
    "{",
    "    public T Make<T>() where T : class",
    "    {",
    "        foreach (var record in records) { Use(record); }",
    "        return default;",
    "    }",
    "}",
  ].join("\n");
  assert.deepEqual(nested(code), []);
});

test("a directive line before a nested type does not hide it", () => {
  const code = [
    "public class Rig",
    "{",
    "    #region Test doubles",
    "    private sealed class Spawner : ISpawner { }",
    "    #endregion",
    "#if DEBUG",
    "    internal class Probe { }",
    "#endif",
    "}",
  ].join("\n");
  assert.deepEqual(
    nested(code).map((type) => type.name),
    ["Spawner", "Probe"],
  );
});

test("other languages have no nested types", () => {
  const code = "class Rig {\n  class Inner {}\n}";
  assert.deepEqual(nested(code, "java"), []);
  assert.deepEqual(nested(code, "ts"), []);
});

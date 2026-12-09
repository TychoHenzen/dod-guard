import assert from "node:assert/strict";
import { test } from "node:test";
import { lineIndex } from "../../../../../skills/quality-refactor/scripts/lib/offsets.mjs";
import {
  findNestedTypes,
  findTypes,
} from "../../../../../skills/quality-refactor/scripts/lib/parse-types.mjs";

const nestedNames = (code, lang = "cs") =>
  findNestedTypes(code, lang, lineIndex(code)).map((type) => type.name);

test("findNestedTypes: a type declared in another type is found", () => {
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
  assert.deepEqual(nestedNames(code), ["Spawner", "Pose", "Helpers"]);
});

test("findNestedTypes: a top-level type is left to findTypes", () => {
  const code = "public class Rig { }\npublic enum Mode { A }";
  assert.deepEqual(nestedNames(code), []);
  assert.deepEqual(
    findTypes(code, "cs", lineIndex(code)).map((type) => type.name),
    ["Rig", "Mode"],
  );
});

test("findNestedTypes: a constraint or a loop variable is not a type", () => {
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
  assert.deepEqual(nestedNames(code), []);
});

test("findNestedTypes: other languages have none", () => {
  const code = "class Rig {\n  class Inner {}\n}";
  assert.deepEqual(nestedNames(code, "java"), []);
  assert.deepEqual(nestedNames(code, "ts"), []);
});

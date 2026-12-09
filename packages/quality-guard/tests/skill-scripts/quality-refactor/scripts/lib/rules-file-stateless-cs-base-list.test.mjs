import assert from "node:assert/strict";
import { test } from "node:test";
import { csFile, statelessNames } from "./rules-file-fixtures.test.mjs";

const stateless = (code) => statelessNames(csFile("src/Spawner.cs", code));

// The interface lives in another file, so the scan sees only the base list.
const spawner = (head, ...members) => [head, "{", ...members, "}"].join("\n");

const BASE_LISTS = [
  ["an interface", "public sealed class Spawner : ICardSpawningService"],
  ["an interface after a class", "public class Spawner : Node, ISpawner"],
  ["a base class, which looks alike", "public class Spawner : SpawnerBase"],
  ["a generic interface", "public class Spawner : IEnumerator<int>"],
  ["a struct", "public struct Spawner : IDisposable"],
  ["a record", "public sealed record Spawner(int Seed) : ISpawner"],
  ["a primary-constructor class", "public class Spawner(int s) : ISpawner"],
];

for (const [label, head] of BASE_LISTS) {
  test(`stateless-method: a public method of ${label} is quiet`, () => {
    const code = spawner(
      head,
      "    public float GetRandomOffset() { return 0.5f; }",
      "    public void OnSpawned(Card card) { }",
    );
    assert.deepEqual(stateless(code), []);
  });
}

test("stateless-method: a public method with no base list reports", () => {
  const code = spawner(
    "public sealed class Spawner",
    "    public float GetRandomOffset() { return 0.5f; }",
  );
  assert.deepEqual(stateless(code), ["GetRandomOffset"]);
});

test("stateless-method: non-public methods report despite a base list", () => {
  const code = spawner(
    "public sealed class Spawner : ISpawner",
    "    private float Offset() { return 0.5f; }",
    "    protected float Jitter() { return 0.25f; }",
    "    float Scale() { return 2f; }",
    "    public float Spawn() { return 1f; }",
  );
  assert.deepEqual(stateless(code), ["Offset", "Jitter", "Scale"]);
});

test("stateless-method: a generic constraint is not a base list", () => {
  const code = spawner(
    "public sealed class Box<T> where T : IComparable<T>",
    "    public int Twice(int x) => x * 2;",
  );
  assert.deepEqual(stateless(code), ["Twice"]);
});

// In `class where U`, `class` ends the first clause and `where` starts the
// next. Taken for a type named where, it hid the real base list and the
// primary-constructor parameter.
test("stateless-method: two constraint clauses keep the type's header", () => {
  const code = [
    "public sealed class Box<T, U>(int seed) : IBox<T>",
    "    where T : class where U : struct",
    "{",
    "    public float Offset() { return 0.5f; }",
    "    private int Next(int n) { return n + seed; }",
    "    private float Jitter() { return 0.25f; }",
    "}",
  ].join("\n");
  assert.deepEqual(stateless(code), ["Jitter"]);
});

test("stateless-method: static methods stay skipped with a base list", () => {
  const code = spawner(
    "public sealed class Spawner : ISpawner",
    "    private static float Offset() { return 0.5f; }",
    "    public static float Jitter() { return 0.25f; }",
  );
  assert.deepEqual(stateless(code), []);
});

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { csFile, scanViolations, tsFile } from "./rules-file-fixtures.test.mjs";

const CLI = fileURLToPath(
  new URL(
    "../../../../../skills/quality-refactor/scripts/quality-scan.mjs",
    import.meta.url,
  ),
);

const stateless = (code) =>
  scanViolations(csFile("src/Spawner.cs", code))
    .filter((violation) => violation.rule === "stateless-method")
    .map((violation) => violation.message.split("(")[0]);

// A type whose interface lives in another file, so the scan sees only the
// base list.
const spawner = (head, ...members) => [head, "{", ...members, "}"].join("\n");

// E1: the maintainer reads the scanner's JSON report, not an internal call.
const E1_SOURCE = [
  spawner(
    "public sealed class TestCardSpawner : ICardSpawningService",
    "    public float GetRandomOffset()",
    "    {",
    "        return 0.5f;",
    "    }",
    "    public void OnSpawned(Card card) { }",
  ),
  // The control: with no base list this one is still advice.
  spawner(
    "public sealed class Rounder",
    "    public int Twice(int x) => x * 2;",
  ),
].join("\n\n");

test("E1: the JSON report lists no finding for an interface implementation", async () => {
  const dir = await mkdtemp(join(tmpdir(), "stateless-base-list-"));
  try {
    await writeFile(join(dir, "TestCardSpawner.cs"), E1_SOURCE);
    const run = spawnSync(
      process.execPath,
      [CLI, dir, `--root=${dir}`, "--format=json", "--rules=stateless-method"],
      { encoding: "utf8" },
    );
    assert.equal(run.status, 0, run.stderr);
    const { violations } = JSON.parse(run.stdout);
    assert.deepEqual(
      violations.map((v) => v.message.split("(")[0]),
      ["Twice"],
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

const BASE_LISTS = [
  ["an interface", "public sealed class Spawner : ICardSpawningService"],
  ["an interface after a base class", "public class Spawner : Node, ISpawner"],
  [
    "a base class, which one file cannot tell from an interface",
    "public class Spawner : SpawnerBase",
  ],
  ["a generic interface", "public class Spawner : IEnumerator<int>"],
  ["a struct", "public struct Spawner : IDisposable"],
  [
    "a record with a primary constructor",
    "public sealed record Spawner(int Seed) : ISpawner",
  ],
  [
    "a class with a primary constructor",
    "public sealed class Spawner(int seed) : ISpawner",
  ],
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

test("stateless-method: a method touching no state with no base list reports", () => {
  const code = spawner(
    "public sealed class Spawner",
    "    public float GetRandomOffset() { return 0.5f; }",
  );
  assert.deepEqual(stateless(code), ["GetRandomOffset"]);
});

test("stateless-method: private, protected and unmarked methods report despite a base list", () => {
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

test("stateless-method: a static method is skipped with or without a base list", () => {
  const code = spawner(
    "public sealed class Spawner : ISpawner",
    "    private static float Offset() { return 0.5f; }",
    "    public static float Jitter() { return 0.25f; }",
  );
  assert.deepEqual(stateless(code), []);
});

// The CardCleaner test doubles are nested in the test class that uses them.
test("stateless-method: a nested class with a base list owns its public methods", () => {
  const code = spawner(
    "public sealed class WorkshopSceneRig",
    "    private int _count;",
    "    public int Count() => _count;",
    "    private sealed class TestCardSpawner : ICardSpawningService",
    "    {",
    "        public float GetRandomOffset() { return 0.5f; }",
    "        public void SpawnCard(Card card) { }",
    "        private float Offset() { return 0.25f; }",
    "    }",
  );
  assert.deepEqual(stateless(code), ["Offset"]);
});

test("stateless-method: an enclosing base list does not cover a nested class without one", () => {
  const code = spawner(
    "public sealed class Rig : Node",
    "    public void Go() { }",
    "    private sealed class Plain",
    "    {",
    "        public int Twice(int x) => x * 2;",
    "    }",
  );
  assert.deepEqual(stateless(code), ["Twice"]);
});

test("stateless-method: a nested primary-constructor read is quiet", () => {
  const code = spawner(
    "public sealed class Rig",
    "    private sealed class Counter(int step)",
    "    {",
    "        public int Next(int n) => n + step;",
    "        public int Twice(int n) => n * 2;",
    "    }",
  );
  assert.deepEqual(stateless(code), ["Twice"]);
});

test("stateless-method: a nested class reading an enclosing name stays quiet", () => {
  const code = spawner(
    "public sealed class Rig",
    "    private const int Limit = 3;",
    "    private sealed class Meter",
    "    {",
    "        public int Cap(int n) => n + Limit;",
    "    }",
  );
  assert.deepEqual(stateless(code), []);
});

test("stateless-method: a local function writing a captured local is not reported", () => {
  const code = spawner(
    "public sealed class Rig",
    "    private int _seen;",
    "    public bool Wait()",
    "    {",
    "        bool completed = false;",
    "        void OnStateChanged(int state) => completed |= state > _seen;",
    "        Hook(OnStateChanged);",
    "        return completed;",
    "    }",
  );
  assert.deepEqual(stateless(code), []);
});

test("stateless-method: a call inside a lambda is not a method", () => {
  const code = spawner(
    "public sealed class Rig",
    "    private Screen _screen;",
    "    private static Mover FindMovement(Screen s) => s.Mover;",
    "    public void Wire()",
    "    {",
    "        _screen.MapGenerated += () => FindMovement(_screen).Done += Finish;",
    "    }",
  );
  assert.deepEqual(stateless(code), []);
});

test("stateless-method: other languages ignore a base list", () => {
  const ts = tsFile(
    "src/spawner.ts",
    [
      "class Spawner implements ISpawner {",
      "  private readonly seed = 1;",
      "  offset(): number {",
      "    return 0.5;",
      "  }",
      "}",
    ].join("\n"),
  );
  const found = scanViolations(ts).filter((v) => v.rule === "stateless-method");
  assert.deepEqual(
    found.map((v) => v.message.split("(")[0]),
    ["offset"],
  );
});

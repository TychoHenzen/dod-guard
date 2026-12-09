import assert from "node:assert/strict";
import { test } from "node:test";
import { csFile, scanViolations } from "./rules-file-fixtures.test.mjs";

const names = (file) =>
  scanViolations(file)
    .filter((violation) => violation.rule === "stateless-method")
    .map((violation) => violation.message.split("(")[0]);
const stateless = (code) => names(csFile("src/Rig.cs", code));
const rig = (...members) =>
  ["public sealed class Rig", "{", ...members, "}"].join("\n");

// The CardCleaner test doubles sit inside the test class that uses them.
test("stateless-method: a nested class with a base list is its own", () => {
  const code = [
    "public sealed class WorkshopSceneRig",
    "{",
    "    private int _count;",
    "    public int Count() => _count;",
    "    private sealed class TestCardSpawner : ICardSpawningService",
    "    {",
    "        public float GetRandomOffset() { return 0.5f; }",
    "        public void SpawnCard(Card card) { }",
    "        private float Offset() { return 0.25f; }",
    "    }",
    "}",
  ].join("\n");
  assert.deepEqual(stateless(code), ["Offset"]);
});

test("stateless-method: an outer base list skips no nested class", () => {
  const code = [
    "public sealed class Rig : Node",
    "{",
    "    public void Go() { }",
    "    private sealed class Plain",
    "    {",
    "        public int Twice(int x) => x * 2;",
    "    }",
    "}",
  ].join("\n");
  assert.deepEqual(stateless(code), ["Twice"]);
});

test("stateless-method: a nested primary-constructor read is quiet", () => {
  const code = rig(
    "    private sealed class Counter(int step)",
    "    {",
    "        public int Next(int n) => n + step;",
    "        public int Twice(int n) => n * 2;",
    "    }",
  );
  assert.deepEqual(stateless(code), ["Twice"]);
});

test("stateless-method: a nested read of an outer name stays quiet", () => {
  const code = rig(
    "    private const int Limit = 3;",
    "    private sealed class Meter",
    "    {",
    "        public int Cap(int n) => n + Limit;",
    "    }",
  );
  assert.deepEqual(stateless(code), []);
});

test("stateless-method: a local function writing a local is no finding", () => {
  const code = rig(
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
  const code = rig(
    "    private Screen _screen;",
    "    private static Mover FindMovement(Screen s) => s.Mover;",
    "    public void Wire()",
    "    {",
    "        _screen.Ready += () => FindMovement(_screen).Done += Finish;",
    "    }",
  );
  assert.deepEqual(stateless(code), []);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  csFile,
  parsedNames,
  statelessNames,
} from "./rules-file-fixtures.test.mjs";

// Code inside a method body declares no member of the type. Each fixture
// also holds Twice, a real stateless method, so a quiet result is not an
// empty scan.
const wiring = (...members) =>
  csFile(
    "src/Wiring.cs",
    ["public sealed class Wiring", "{", ...members, "}"].join("\n"),
  );

// The local function reads no field, so only the local-function guard keeps
// it quiet.
test("stateless-method: a local function writing a local is no finding", () => {
  const file = wiring(
    "    private bool _ready;",
    "    public bool Wait()",
    "    {",
    "        bool completed = _ready;",
    "        void OnStateChanged(int state) => completed |= state > 0;",
    "        Watch(OnStateChanged);",
    "        return completed;",
    "    }",
    "    public int Twice(int x) => x * 2;",
  );
  assert.deepEqual(statelessNames(file), ["Twice"]);
});

// The second lambda gives the call a body, so only the declaration check
// keeps `Find(_screen)` out of the method list.
test("stateless-method: a call inside a lambda is not a method", () => {
  const file = wiring(
    "    private Screen _screen;",
    "    private static Mover Find(Screen s) => s.Mover;",
    "    public void Wire()",
    "    {",
    "        _screen.Ready += () => Find(_screen).Done += () => End();",
    "    }",
    "    public int Twice(int x) => x * 2;",
  );
  assert.deepEqual(parsedNames(file), ["Find", "Wire", "Twice"]);
  assert.deepEqual(statelessNames(file), ["Twice"]);
});

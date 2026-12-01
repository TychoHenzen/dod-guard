import assert from "node:assert/strict";
import { test } from "node:test";
import { csFile, scanViolations } from "./rules-file-fixtures.test.mjs";

const stateless = (code) =>
  scanViolations(csFile("src/Crate.cs", code))
    .filter((violation) => violation.rule === "stateless-method")
    .map((violation) => violation.message.split("(")[0]);

const crate = (base, ...members) => [`public partial class Crate${base}`, "{", ...members, "}"].join("\n");

// Each member reaches a base-class member the file never declares.
const REACHES_BASE = [
  ["a call to an inherited method", crate(" : Node", "    public void Retire() { QueueFree(); }")],
  ["a write to an inherited property", crate(" : Godot.Node3D", "    public void Hide() { Visible = false; }")],
  ["an expression-bodied write", crate(" : Node3D", "    public void Hide() => Visible = false;")],
  ["a compound write", crate(" : Node", "    public void Bump(int n) { Priority += n; }")],
  ["an increment", crate(" : Node", "    public void Bump() { Priority++; }")],
  ["a generic call", crate(" : Control", '    public void Title() { GetNode<Label>("t").Text = "a"; }')],
  ["a base past its interface", crate(" : Node, IDisposable", "    public void Drop() { RemoveChild(null); }")],
  ["a primary-constructor base", crate("(int c) : Base(c)", "    public void Grow() => Resize(2);")],
  ["an explicit base access", crate("", "    public string Name() => base.ToString();")],
];

for (const [label, code] of REACHES_BASE) {
  test(`stateless-method: ${label} in a derived class is quiet`, () => {
    assert.deepEqual(stateless(code), []);
  });
}

test("stateless-method: a class without a base list still reports a bare call it cannot resolve", () => {
  const code = crate("", "    public void Empty() { AssertThat(1).IsEqual(1); }");
  assert.deepEqual(stateless(code), ["Empty"]);
});

test("stateless-method: a class that only implements interfaces still reports a bare call", () => {
  const code = crate(" : IWalker, IDisposable", "    public int Twice(int x) => Clamp(x * 2);");
  assert.deepEqual(stateless(code), ["Twice"]);
});

test("stateless-method: a derived class still reports members that only build new values", () => {
  const code = crate(
    " : Control",
    "    public Options Make(int n) => new Options",
    "    {",
    "        Limit = n,",
    "        Depth = 2,",
    "    };",
    "    public Options Next(Options o) => o with",
    "    {",
    "        Limit = 1",
    "    };",
    "    public Vector3 Up() => new Vector3(0, 1, 0);",
  );
  assert.deepEqual(stateless(code), ["Make", "Next", "Up"]);
});

test("stateless-method: a derived class still reports calls to its own static, local and recursive members", () => {
  const code = crate(
    " : Node",
    "    private static int Clamp(int x) => x;",
    "    public int Twice(int x) => Clamp(x * 2);",
    "    public int Sum(int x) { int Add(int a) => a + 1; return Add(x); }",
    "    public int Fact(int n) => n <= 1 ? 1 : n * Fact(n - 1);",
  );
  assert.deepEqual(stateless(code), ["Twice", "Sum", "Fact"]);
});

test("stateless-method: a record struct names no base class", () => {
  const code = [
    "public readonly record struct Pose(float Angle) : IComparable<Pose>",
    "{",
    "    public float Turn(float by) => Wrap(by);",
    "}",
  ].join("\n");
  assert.deepEqual(stateless(code), ["Turn"]);
});

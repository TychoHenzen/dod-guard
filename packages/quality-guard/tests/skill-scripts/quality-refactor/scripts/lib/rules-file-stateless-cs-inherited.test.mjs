import assert from "node:assert/strict";
import { test } from "node:test";
import { csFile, scanViolations } from "./rules-file-fixtures.test.mjs";

const stateless = (code) =>
  scanViolations(csFile("src/Crate.cs", code))
    .filter((violation) => violation.rule === "stateless-method")
    .map((violation) => violation.message.split("(")[0]);

const crate = (base, ...members) =>
  [`public partial class Crate${base}`, "{", ...members, "}"].join("\n");

// Each member reaches a base-class member the file never declares.
const REACHES_BASE = [
  ["a call to an inherited method", " : Node",
    "public void Retire() { QueueFree(); }"],
  ["a write to an inherited property", " : Godot.Node3D",
    "public void Hide() { Visible = false; }"],
  ["an expression-bodied write", " : Node3D",
    "public void Hide() => Visible = false;"],
  ["a compound write", " : Node",
    "public void Bump(int n) { Priority += n; }"],
  ["an increment", " : Node", "public void Bump() { Priority++; }"],
  ["a generic call", " : Control",
    'public void Title() { GetNode<Label>("t").Text = "a"; }'],
  ["a base before its interfaces", " : Node, IDisposable",
    "public void Drop() { RemoveChild(null); }"],
  ["a primary-constructor base", "(int c) : Base(c)",
    "public void Grow() => Resize(2);"],
  ["an explicit base access", "", "public string Name() => base.ToString();"],
];

for (const [label, base, member] of REACHES_BASE) {
  test(`stateless-method: ${label} in a derived class is quiet`, () => {
    assert.deepEqual(stateless(crate(base, `    ${member}`)), []);
  });
}

test("stateless-method: no base list still reports an unresolved call", () => {
  const code = crate("", "    public void Empty() { AssertThat(1); }");
  assert.deepEqual(stateless(code), ["Empty"]);
});

test("stateless-method: only interfaces in the base list still reports", () => {
  const code = crate(
    " : IWalker, IDisposable",
    "    public int Twice(int x) => Clamp(x * 2);",
  );
  assert.deepEqual(stateless(code), ["Twice"]);
});

test("stateless-method: building new values in a derived class reports", () => {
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

test("stateless-method: own static, local and recursive calls report", () => {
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

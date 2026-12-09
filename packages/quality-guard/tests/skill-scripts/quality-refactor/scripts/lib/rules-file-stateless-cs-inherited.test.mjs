import assert from "node:assert/strict";
import { test } from "node:test";
import { csFile, scanViolations } from "./rules-file-fixtures.test.mjs";

const stateless = (code) =>
  scanViolations(csFile("src/Crate.cs", code))
    .filter((violation) => violation.rule === "stateless-method")
    .map((violation) => violation.message.split("(")[0]);

const crate = (base, ...members) =>
  [`public partial class Crate${base}`, "{", ...members, "}"].join("\n");

// Each public member reaches a base-class member the file never declares.
const REACHES_BASE = [
  ["an inherited call", " : Node", "void Go() { QueueFree(); }"],
  ["an inherited write", " : Godot.Node3D", "void Hide() { Visible = false; }"],
  [
    "an expression-bodied write",
    " : Node3D",
    "void Hide() => Visible = false;",
  ],
  ["a compound write", " : Node", "void Bump(int n) { Priority += n; }"],
  ["an increment", " : Node", "void Bump() { Priority++; }"],
  ["a generic call", " : Control", 'void Find() { GetNode<Label>("t"); }'],
  [
    "a base, then interfaces",
    " : Node, IDisposable",
    "void Drop() { Free(); }",
  ],
  [
    "a primary-constructor base",
    "(int c) : Base(c)",
    "void Up() => Resize(2);",
  ],
  ["an explicit base access", "", "string Name() => base.ToString();"],
  ["a _Ready override", " : Node", "override void _Ready() { Speed = 1; }"],
];

for (const [label, base, member] of REACHES_BASE) {
  test(`stateless-method: ${label} in a derived class is quiet`, () => {
    assert.deepEqual(stateless(crate(base, `    public ${member}`)), []);
  });
}

test("stateless-method: no base list still reports an unresolved call", () => {
  const code = crate("", "    public void Empty() { AssertThat(1); }");
  assert.deepEqual(stateless(code), ["Empty"]);
});

// A public method of a type with a base list is quiet whatever it reads, so
// the same members protected prove the inherited-call reading still decides.
for (const [label, base, member] of REACHES_BASE) {
  test(`stateless-method: ${label} in a derived class, protected, is quiet`, () => {
    assert.deepEqual(stateless(crate(base, `    protected ${member}`)), []);
  });
}

test("stateless-method: only interfaces in the base list still reports a private method", () => {
  const code = crate(
    " : IWalker, IDisposable",
    "    private int Twice(int x) => Clamp(x * 2);",
  );
  assert.deepEqual(stateless(code), ["Twice"]);
});

test("stateless-method: building new values in a derived class reports private methods", () => {
  const code = crate(
    " : Control",
    "    private Options Make(int n) => new Options",
    "    {",
    "        Limit = n,",
    "        Depth = 2,",
    "    };",
    "    private Options Next(Options o) => o with",
    "    {",
    "        Limit = 1",
    "    };",
    "    private Vector3 Up() => new Vector3(0, 1, 0);",
  );
  assert.deepEqual(stateless(code), ["Make", "Next", "Up"]);
});

test("stateless-method: own static, local and recursive calls report private methods", () => {
  const code = crate(
    " : Node",
    "    private static int Clamp(int x) => x;",
    "    private int Twice(int x) => Clamp(x * 2);",
    "    private int Sum(int x) { int Add(int a) => a + 1; return Add(x); }",
    "    private int Fact(int n) => n <= 1 ? 1 : n * Fact(n - 1);",
  );
  assert.deepEqual(stateless(code), ["Twice", "Sum", "Fact"]);
});

test("stateless-method: a record struct names no base class for a private method", () => {
  const code = [
    "public readonly record struct Pose(float Angle) : IComparable<Pose>",
    "{",
    "    private float Turn(float by) => Wrap(by);",
    "}",
  ].join("\n");
  assert.deepEqual(stateless(code), ["Turn"]);
});

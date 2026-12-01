import assert from "node:assert/strict";
import { test } from "node:test";
import { csFile, scanViolations } from "./rules-file-fixtures.test.mjs";

const stateless = (code) =>
  scanViolations(csFile("src/Ledger.cs", code))
    .filter((violation) => violation.rule === "stateless-method")
    .map((violation) => violation.message.split("(")[0]);

// Each member reads instance state, written the way C# reads naturally.
const READS_STATE = [
  [
    "a with expression over a call",
    ["public sealed class Ledger", "{", "    private readonly int _base;",
      "    public Entry Next(int n) => Shift(n + _base) with { Kind = 1 };",
      "    private static Entry Shift(int n) => new Entry(n);", "}"],
  ],
  [
    "a target-typed new with an initializer",
    ["public sealed class Ledger", "{", "    private readonly int _limit;",
      "    public Options Make() => new() { Limit = _limit };", "}"],
  ],
  [
    "an is pattern after a call",
    ["public sealed class Ledger", "{", "    private readonly int _count;",
      "    public int Seat(int id) { if (Find(id) is { } seat) return seat + _count; return 0; }",
      "    private static int? Find(int id) => null;", "}"],
  ],
  [
    "a record struct member reading its primary-constructor property",
    ["public readonly record struct Fluid(string Id)", "{",
      "    public string Name => Id.Replace('_', ' ');",
      "    public string Upper() => Id.ToUpperInvariant();", "}"],
  ],
  [
    "a record reading a primary-constructor property in an interpolation",
    ["public sealed record Part(string Noun)", "{", "    public string Label() => $\"part {Noun}\";", "}"],
  ],
  [
    "a member reading this in an interpolation",
    ["public sealed record Part(string Noun)", "{", "    public string Label() => $\"part {this.Noun}\";", "}"],
  ],
  [
    "a primary-constructor class reading its parameter",
    ["public sealed class Store(int capacity)", "{", "    public int Room(int used) => capacity - used;", "}"],
  ],
  [
    "a Godot override that only sets an inherited property",
    ["public partial class PieceBudget : Node", "{", "    public override void _Ready()", "    {",
      "        ProcessPhysicsPriority = int.MaxValue;", "    }", "}"],
  ],
  [
    "an explicit interface implementation",
    ["public sealed class Grid : IWalker", "{", "    private int _size;",
      "    int IWalker.Step(int from) => from + 1;", "}"],
  ],
  [
    "a default interface member calling an abstract one",
    ["public interface ITopology", "{", "    IEnumerable<int> Neighbors(int cell);",
      "    IEnumerable<int> Window(int cell) => Neighbors(cell);", "}"],
  ],
];

for (const [label, lines] of READS_STATE) {
  test(`stateless-method: ${label} is quiet`, () => {
    assert.deepEqual(stateless(lines.join("\n")), []);
  });
}

test("stateless-method: a member returning a typed new with an initializer is still reported by its own name", () => {
  const code = [
    "public sealed class Ledger",
    "{",
    "    private int _limit;",
    "    public Options Make(int n) => new Options(n) { Limit = n };",
    "    public int Use() => _limit;",
    "}",
  ].join("\n");
  assert.deepEqual(stateless(code), ["Make"]);
});

test("stateless-method: a record member that reads only its arguments is still reported", () => {
  const code = [
    "public readonly record struct Fluid(string Id)",
    "{",
    "    public static string Clean(string raw) => raw.Trim();",
    "    public string Shout(string raw) => raw.ToUpperInvariant();",
    "}",
  ].join("\n");
  assert.deepEqual(stateless(code), ["Shout"]);
});

test("stateless-method: a static member above does not hide the method below it", () => {
  const code = [
    "public sealed class Ledger",
    "{",
    "    private int _limit;",
    "    private static int One() => 1;",
    "    public int Twice(int x) => x * 2;",
    "    public int Use() => _limit;",
    "}",
  ].join("\n");
  assert.deepEqual(stateless(code), ["Twice"]);
});

test("stateless-method: a method in a body-less record's neighbour is judged by its own type", () => {
  const code = [
    "public readonly record struct Pose(float Angle);",
    "public sealed class Ledger",
    "{",
    "    private int _limit;",
    "    public Ledger() { }",
    "    public int Twice(int x) => x * 2;",
    "}",
  ].join("\n");
  assert.deepEqual(stateless(code), ["Twice"]);
});

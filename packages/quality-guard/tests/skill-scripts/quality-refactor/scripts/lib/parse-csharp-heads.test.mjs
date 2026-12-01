import assert from "node:assert/strict";
import { test } from "node:test";
import {
  findFunctions,
} from "../../../../../skills/quality-refactor/scripts/lib/parse.mjs";
import {
  strip,
} from "../../../../../skills/quality-refactor/scripts/lib/strip.mjs";

const names = (code) =>
  findFunctions(strip(code, "cs"), "cs", code).map((fn) => fn.name);
const inClass = (...members) =>
  ["public sealed class Ledger : Node", "{", ...members, "}"].join("\n");

// Each construct below puts braces or `=>` after a call. None is a method.
const NOT_METHODS = [
  ["a with expression", "Entry Next(int n) => Shift(n) with { P = _last };"],
  ["a target-typed new with an initializer", "Opt Make() => new() { L = 1 };"],
  ["a typed new with an initializer", "Opt Make() => new Opt(3) { L = 1 };"],
  ["a switch on a call", "int Kind(int i) => Sort(i) switch { _ => 1 };"],
  ["an is pattern after a call", "void Use() { if (F(1) is { } n) Log(n); }"],
  ["a nameof switch arm", "bool R(string p) => p switch { nameof(L) => 1 };"],
  ["a member call switched on", "bool R(object p) => p.N() switch { _ => 1 };"],
  ["a call returned with an initializer", "O M() { return B(1) with { }; }"],
];

for (const [label, member] of NOT_METHODS) {
  test(`C# parsing: ${label} is not a method`, () => {
    const found = names(inClass(`    public ${member}`));
    assert.equal(found.length, 1, `found ${found.join(", ")}`);
  });
}

test("C# parsing: a resumed scan never starts inside an identifier", () => {
  const code = inClass("    public Entry Next(int n) => Shift(n) with { };");
  assert.deepEqual(names(code), ["Next"]);
});

test("C# parsing: a #region line with parentheses hides no method", () => {
  const code = inClass(
    "    #region Helpers (manual testing)",
    "    private static (int Slot, int Index)? SeatOf(int id) { return null; }",
    "    #endregion",
  );
  assert.deepEqual(names(code), ["SeatOf"]);
});

test("C# parsing: a record or primary-constructor type is no method", () => {
  const code = [
    "public readonly record struct Fluid(string Id)",
    "{",
    "    public string Upper() => Id.ToUpperInvariant();",
    "}",
    "public sealed class Store(int capacity) : Base(capacity)",
    "{",
    "    public int Room(int used) => capacity - used;",
    "}",
  ].join("\n");
  assert.deepEqual(names(code), ["Upper", "Room"]);
});

test("C# parsing: every declaration form is still a method", () => {
  const code = inClass(
    "    [Fact] public void Plain() { }",
    "    public Ledger(int x) : base(x) { }",
    "    static Ledger() { }",
    "    ~Ledger() { }",
    "    public async Task<List<int>> Load<T>() where T : new() { }",
    "    IEnumerable<int> IWalker.Walk(int from) => Steps(from);",
    "    public static implicit operator int(Ledger l) => l.Count;",
    "    public ref readonly int[,] Grid() => ref _grid;",
    "    public (int A, int B)[] Pairs() { int Local(int a) => a; }",
    "    protected override void _Ready() { }",
  );
  assert.deepEqual(names(code), [
    "Plain",
    "Ledger",
    "Ledger",
    "Ledger",
    "Load",
    "Walk",
    "int",
    "Grid",
    "Pairs",
    "Local",
    "_Ready",
  ]);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { findFunctions } from "../../../../../skills/quality-refactor/scripts/lib/parse.mjs";
import { strip } from "../../../../../skills/quality-refactor/scripts/lib/strip.mjs";

const names = (code) => findFunctions(strip(code, "cs"), "cs", code).map((fn) => fn.name);
const inClass = (...members) => ["public sealed class Ledger : Node", "{", ...members, "}"].join("\n");

// Each construct below puts braces or `=>` after a call. None is a method.
const NOT_METHODS = [
  ["a with expression", "    public Entry Next(int n) => Shift(n) with { Previous = _last };"],
  ["a target-typed new with an initializer", "    public Options Make() => new() { Limit = _limit };"],
  ["a typed new with an initializer", "    public Options Make() => new Options(3) { Limit = _limit };"],
  ["a switch on a call", "    public int Kind(int id) => Classify(id) switch { 0 => _limit, _ => 1 };"],
  ["an is pattern after a call", "    public void Use(int id) { if (Find(id) is { } name) Log(name); }"],
  ["a nameof switch arm", "    public bool Reverts(string p) => p switch { nameof(Limit) => true, _ => false };"],
  ["a member call switched on", "    public bool Reverts(object p) => p.ToString() switch { _ => true };"],
  ["a call returned with an initializer", "    public Options Make() { return Build(1) with { Limit = 2 }; }"],
];

for (const [label, member] of NOT_METHODS) {
  test(`C# parsing: ${label} is not a method`, () => {
    const found = names(inClass(member));
    assert.equal(found.length, 1, `found ${found.join(", ")}`);
  });
}

test("C# parsing: a resumed scan never starts inside an identifier", () => {
  const found = names(inClass("    public Entry Next(int n) => Shift(n) with { A = 1 };"));
  assert.deepEqual(found, ["Next"]);
});

test("C# parsing: a #region line with parentheses hides no method", () => {
  const code = inClass(
    "    #region Helpers (manual testing)",
    "    private static (int Slot, int Index)? SeatOf(int id) { return null; }",
    "    #endregion",
  );
  assert.deepEqual(names(code), ["SeatOf"]);
});

test("C# parsing: a record or primary-constructor class is not a method named after it", () => {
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
    "    public async Task<List<int>> Load<T>() where T : new() { return null; }",
    "    IEnumerable<int> IWalker.Walk(int from) => Steps(from);",
    "    public static implicit operator int(Ledger l) => l.Count;",
    "    public ref readonly int[,] Grid() => ref _grid;",
    "    public (int A, int B)[] Pairs() { int Local(int a) => a; return null; }",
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

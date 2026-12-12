import assert from "node:assert/strict";
import { test } from "node:test";
import { csFile, statelessNames } from "./rules-file-fixtures.test.mjs";

const stateless = (code) => statelessNames(csFile("src/StaffReport.cs", code));

const derived = (...members) =>
  [
    "public class StaffReport : StaffServiceTestBase",
    "{",
    ...members,
    "}",
  ].join("\n");

const LOAD_AND_COUNT = [
  // biome-ignore lint/security/noSecrets: a C# method name, not a credential
  "    private int LoadAndCountWarnings(Save save)",
  "    {",
  "        var warnings = _staff.Load(save);",
  "        return warnings.Count;",
  "    }",
];

test("stateless-method: E1 a call through an inherited field is quiet", () => {
  assert.deepEqual(stateless(derived(...LOAD_AND_COUNT)), []);
});

test("stateless-method: E2 reading an inherited field is quiet", () => {
  const code = derived(
    "    private int Remaining(int used)",
    "    {",
    "        return _limit - used;",
    "    }",
  );
  assert.deepEqual(stateless(code), []);
});

test("stateless-method: E3 writing an inherited field is quiet", () => {
  const code = derived(
    "    private void Reset()",
    "    {",
    "        _count = 0;",
    "    }",
  );
  assert.deepEqual(stateless(code), []);
});

test("stateless-method: the real findings stay beside the quiet ones", () => {
  const code = derived(
    ...LOAD_AND_COUNT,
    "    private int Remaining(int used) { return _limit - used; }",
    "    private void Reset() { _count = 0; }",
    "    private void Again() { Refresh(); }",
    "    private void Hide() { Visible = false; }",
    "    private int Twice(int value) { return value * 2; }",
    "    private void Drop(int value) { _ = value.ToString(); }",
  );
  assert.deepEqual(stateless(code), ["Twice", "Drop"]);
});

// Each body reaches the object through an underscore name it never declares.
const USES_INHERITED_FIELD = [
  ["a compound write", "private void Add(int n) { _total += n; }"],
  ["an increment", "private void Bump() { _hits++; }"],
  ["a write in an expression body", "private void Clear() => _items = null;"],
  ["a call on it", "private void Go() { _timer.Start(); }"],
  ["a null-conditional call", "private void Go() { _timer?.Start(); }"],
  ["an out argument", "private bool Fill(Map m) => m.TryGet(1, out _cache);"],
  ["a ref argument", "private int Swap() => Cpu.Exchange(ref _slot, 1);"],
  ["a lambda body", "private int Pick(int[] a) => a.Count(x => x > _min);"],
  ["an interpolation", 'private string Label() => $"item {_name}";'],
  [
    "an interpolated member of this",
    'private string Label() => $"item {this._name}";',
  ],
  ["a ternary branch", "private int Pick(bool c) => c? _a : 0;"],
  [
    "a ternary branch with a call",
    "private int Pick(bool c) => c? _a.Next() : 0;",
  ],
  [
    "a ternary branch after an index",
    "private int Pick(bool[] a) => a[0]? _b : 0;",
  ],
  ["a double underscore", "private int Peek() => __cursor;"],
  ["an underscore PascalCase call", "private void Wake() { _Ready(); }"],
];

for (const [label, member] of USES_INHERITED_FIELD) {
  test(`stateless-method: ${label} on an inherited field is quiet`, () => {
    assert.deepEqual(stateless(derived(`    ${member}`)), []);
  });
}

test("stateless-method: a name after a leading keyword is a use", () => {
  const code = derived(
    "    private int A() { return _x; }",
    "    private void B() { throw _error; }",
    "    private int C() { foreach (var v in _items) return v; return 0; }",
  );
  assert.deepEqual(stateless(code), []);
});

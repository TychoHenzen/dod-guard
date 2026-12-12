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

// Each method names its underscore identifier itself, so it reads no field
// and still gets the finding.
const DECLARES_ITS_OWN = [
  ["a parameter", "private int F(int _v) => _v * 2;"],
  ["a defaulted parameter", "private int F(int _v = 1) => _v * 2;"],
  ["a modified parameter", "private int F(in int _v) => _v * 2;"],
  ["a local", "private int F(int v) { var _s = v * 2; return _s; }"],
  ["a typed local", "private int F(int v) { int _s = v * 2; return _s; }"],
  [
    "a generic local",
    "private int F() { List<int> _a = new(); return _a[0]; }",
  ],
  [
    "an array local",
    "private int F(int v) { int[] _a = new int[v]; return 1; }",
  ],
  ["a nullable local", "private int F(int v) { int? _a = v; return _a ?? 0; }"],
  [
    "a nullable reference local",
    "private int F(string s) { string? _s = s; return _s?.Length ?? 0; }",
  ],
  [
    "a nullable generic local",
    "private int F() { List<int>? _a = null; return _a?.Count ?? 0; }",
  ],
  [
    "a nullable array local",
    "private int F() { int[]? _a = null; return _a?.Length ?? 0; }",
  ],
  [
    "a foreach variable",
    "private void F(int[] a) { foreach (var _x in a) {} }",
  ],
  [
    "a nullable foreach variable",
    "private void F(int[] a) { foreach (int? _x in a) {} }",
  ],
  [
    "an out variable",
    "private int F(string s) { T.Try(s, out var _n); return _n; }",
  ],
  [
    "a pattern variable",
    "private int F(object o) => o is string _s ? _s.Length : 0;",
  ],
  [
    "a catch variable",
    "private int F() { try { return 1; } catch (Err _e) { return 2; } }",
  ],
  ["a lambda parameter", "private int F(int[] a) => a.Count(_x => _x > 1);"],
  [
    "a lambda parameter list",
    "private int F(int[] a) => a.Aggregate((_p, _q) => _p + _q);",
  ],
  [
    "a typed lambda list",
    "private int F(int[] a) => a.Aggregate((int _p, int _q) => _p);",
  ],
  [
    "a deconstructed local",
    "private int F(int v) { var (_a, _b) = (v, v); return _a; }",
  ],
  ["a discard", "private void F(int v) { _ = v.ToString(); }"],
  ["a lambda discard", "private int F(int[] a) => a.Count(_ => true);"],
  ["a member of another object", "private int F(StaffReport o) => o._count;"],
  [
    "a member of another object in an interpolation",
    'private string F(StaffReport o) => $"{o._count}";',
  ],
  [
    "a member of a call result in an interpolation",
    'private string F(StaffReport o) => $"{o.Next()._count}";',
  ],
];

for (const [label, member] of DECLARES_ITS_OWN) {
  test(`stateless-method: ${label} is not inherited state`, () => {
    assert.deepEqual(stateless(derived(`    ${member}`)), ["F"]);
  });
}

test("stateless-method: an own static _Clamp is not inherited", () => {
  const code = derived(
    "    private int Pick(int v) => _Clamp(v);",
    "    private static int _Clamp(int v) => v;",
  );
  assert.deepEqual(stateless(code), ["Pick"]);
});

test("stateless-method: a declaration in one method spares only it", () => {
  const code = derived(
    "    private int Twice(int _value) => _value * 2;",
    "    private int Limit(int v) => _value + v;",
  );
  assert.deepEqual(stateless(code), ["Twice"]);
});

test("stateless-method: a comment or string with a name is no use", () => {
  const code = derived(
    "    private int Twice(int v)",
    "    {",
    "        // _staff is the base field, but nothing here touches it",
    '        return v * 2 + "_limit".Length;',
    "    }",
  );
  assert.deepEqual(stateless(code), ["Twice"]);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { csFile, scanViolations } from "./rules-file-fixtures.test.mjs";

const stateless = (lines) =>
  scanViolations(csFile("src/Ledger.cs", lines.join("\n")))
    .filter((violation) => violation.rule === "stateless-method")
    .map((violation) => violation.message.split("(")[0]);
const ledger = (...members) => ["public class Ledger", "{", ...members, "}"];

// Each member reads instance state, written the way C# reads naturally.
const READS_STATE = [
  [
    "a with expression over a call",
    ledger(
      "    private readonly int _base;",
      "    public Entry Next(int n) => Shift(n + _base) with { Kind = 1 };",
      "    private static Entry Shift(int n) => new Entry(n);",
    ),
  ],
  [
    "a target-typed new with an initializer",
    ledger(
      "    private readonly int _limit;",
      "    public Options Make() => new() { Limit = _limit };",
    ),
  ],
  [
    "an is pattern after a call",
    ledger(
      "    private readonly int _count;",
      "    public int Seat(int id)",
      "    {",
      "        if (Find(id) is { } seat) return seat + _count;",
      "        return 0;",
      "    }",
      "    private static int? Find(int id) => null;",
    ),
  ],
  [
    "an explicit interface implementation",
    [
      "public sealed class Grid : IWalker",
      "{",
      "    private int _size;",
      "    int IWalker.Step(int from) => from + 1;",
      "}",
    ],
  ],
  [
    "a default interface member calling an abstract one",
    [
      "public interface ITopology",
      "{",
      "    IEnumerable<int> Neighbors(int cell);",
      "    IEnumerable<int> Window(int cell) => Neighbors(cell);",
      "}",
    ],
  ],
];

for (const [label, lines] of READS_STATE) {
  test(`stateless-method: ${label} is quiet`, () => {
    assert.deepEqual(stateless(lines), []);
  });
}

// `static` on One must not hide Twice, the next member.
test("stateless-method: a typed new and a member under a static report", () => {
  const lines = ledger(
    "    private int _limit;",
    "    private static int One() => 1;",
    "    public int Twice(int x) => x * 2;",
    "    public Options Make(int n) => new Options(n) { Limit = n };",
    "    public int Use() => _limit;",
  );
  assert.deepEqual(stateless(lines), ["Twice", "Make"]);
});

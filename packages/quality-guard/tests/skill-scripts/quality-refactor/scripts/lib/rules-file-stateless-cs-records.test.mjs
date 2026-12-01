import assert from "node:assert/strict";
import { test } from "node:test";
import { csFile, scanViolations } from "./rules-file-fixtures.test.mjs";

const stateless = (lines) =>
  scanViolations(csFile("src/Fluid.cs", lines.join("\n")))
    .filter((violation) => violation.rule === "stateless-method")
    .map((violation) => violation.message.split("(")[0]);
const typed = (head, ...members) => [head, "{", ...members, "}"];

// Each member reads its type's primary-constructor state.
const READS_PRIMARY = [
  [
    "a record struct reading its primary-constructor property",
    "public readonly record struct Fluid(string Id)",
    "    public string Name => Id.Replace('_', ' ');",
    "    public string Upper() => Id.ToUpperInvariant();",
  ],
  [
    "a record reading a primary-constructor property in an interpolation",
    "public sealed record Part(string Noun)",
    '    public string Label() => $"part {Noun}";',
  ],
  [
    "a member reading this in an interpolation",
    "public sealed record Part(string Noun)",
    '    public string Label() => $"part {this.Noun}";',
  ],
  [
    "a primary-constructor class reading its parameter",
    "public sealed class Store(int capacity)",
    "    public int Room(int used) => capacity - used;",
  ],
];

for (const [label, head, ...members] of READS_PRIMARY) {
  test(`stateless-method: ${label} is quiet`, () => {
    assert.deepEqual(stateless(typed(head, ...members)), []);
  });
}

test("stateless-method: a record member reading only arguments reports", () => {
  const lines = typed(
    "public readonly record struct Fluid(string Id)",
    "    public static string Clean(string raw) => raw.Trim();",
    "    public string Shout(string raw) => raw.ToUpperInvariant();",
  );
  assert.deepEqual(stateless(lines), ["Shout"]);
});

test("stateless-method: a body-less record leaves its neighbour", () => {
  const lines = [
    "public readonly record struct Pose(float Angle);",
    ...typed(
      "public class Ledger",
      "    private int _limit;",
      "    public Ledger() { }",
      "    public int Twice(int x) => x * 2;",
    ),
  ];
  assert.deepEqual(stateless(lines), ["Twice"]);
});

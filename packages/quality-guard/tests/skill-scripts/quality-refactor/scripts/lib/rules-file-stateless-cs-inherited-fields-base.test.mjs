import assert from "node:assert/strict";
import { test } from "node:test";
import { csFile, statelessNames } from "./rules-file-fixtures.test.mjs";

// Only a class that names a base class can inherit a field.
const METHOD = "    private int Remaining(int used) => _limit - used;";
const reported = (base) =>
  statelessNames(csFile("src/Gauge.cs", `class Gauge${base}\n{\n${METHOD}\n}`));

test("stateless-method: a qualified base class counts as a base", () => {
  assert.deepEqual(reported(" : Tests.Shop.GaugeBase"), []);
});

test("stateless-method: a base class after a generic name counts", () => {
  assert.deepEqual(reported(" : Base<int>, IDisposable"), []);
});

test("stateless-method: no base class still reports _limit", () => {
  assert.deepEqual(reported(""), ["Remaining"]);
});

test("stateless-method: an interface-only base reports _limit", () => {
  assert.deepEqual(reported(" : IDisposable, IComparable"), ["Remaining"]);
});

test("stateless-method: a record struct reports _limit", () => {
  const code = `record struct Gauge(int Max) : IComparable\n{\n${METHOD}\n}`;
  assert.deepEqual(statelessNames(csFile("src/Gauge.cs", code)), ["Remaining"]);
});

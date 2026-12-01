import assert from "node:assert/strict";
import { test } from "node:test";
import { csFile, scanViolations } from "./rules-file-fixtures.test.mjs";

const RULES = new Set(["output-parameter", "flag-parameter"]);
const smells = (code, rel = "src/Parser.cs") =>
  scanViolations(csFile(rel, code))
    .filter((violation) => RULES.has(violation.rule))
    .map((violation) => `${violation.rule} ${violation.message.split("(")[0]}`);

test("output-parameter: an override keeps the ref its base type declares", () => {
  const code = [
    "public sealed class IdConverter : JsonConverter<Id>",
    "{",
    "    public override Id Read(ref Utf8JsonReader reader, Type type, JsonSerializerOptions options) =>",
    "        new Id(reader.GetString());",
    "}",
  ].join("\n");
  assert.deepEqual(smells(code), []);
});

test("output-parameter: Deconstruct keeps the out parameters C# deconstruction requires", () => {
  const code = [
    "public sealed class Pair",
    "{",
    "    private int _a;",
    "    public void Deconstruct(out int a, out int b) { a = _a; b = 2; }",
    "}",
  ].join("\n");
  assert.deepEqual(smells(code), []);
});

test("output-parameter: a signature the author chose still reports ref and out, not in or ref readonly", () => {
  const code = [
    "public sealed class Parser",
    "{",
    "    private int _base;",
    "    public bool TryRead(string text, out int value) { value = _base; return true; }",
    "    public void Bump(ref int counter) { counter += _base; }",
    "    public int Peek(in Big big) => big.X + _base;",
    "    public int Look(ref readonly Big big) => big.X + _base;",
    "}",
  ].join("\n");
  assert.deepEqual(smells(code), ["output-parameter TryRead", "output-parameter Bump"]);
});

test("flag-parameter: a bool data column of a parameterized test is quiet", () => {
  const code = [
    "public sealed class ParserTests",
    "{",
    "    [Theory]",
    '    [InlineData("1", true)]',
    "    public static void Reads(string text, bool expected) => Assert.Equal(expected, Parse(text));",
    "",
    '    [TestCase("1", true)]',
    "    public void Nunit(string text, bool expected) { }",
    "",
    '    [DataTestMethod, DataRow("1", true)]',
    "    public void MsTest(string text, bool expected) { }",
    "}",
  ].join("\n");
  assert.deepEqual(smells(code, "tests/ParserTests.cs"), []);
});

test("flag-parameter: a test helper and a production method still report their flags", () => {
  const code = [
    "public sealed class ParserTests",
    "{",
    "    [Fact]",
    "    public static void Quiet() => Run(false);",
    "    private static void Run(bool verbose) { }",
    "    public void Print(string text, bool verbose) { }",
    "}",
  ].join("\n");
  assert.deepEqual(smells(code), ["flag-parameter Run", "flag-parameter Print"]);
});

test("flag-parameter: an override keeps the bool its base type declares", () => {
  const code = [
    "public sealed class Handle : SafeResource",
    "{",
    "    protected override void Dispose(bool disposing) { }",
    "}",
  ].join("\n");
  assert.deepEqual(smells(code), []);
});

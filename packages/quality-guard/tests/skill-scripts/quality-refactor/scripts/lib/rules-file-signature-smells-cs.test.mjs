import assert from "node:assert/strict";
import { test } from "node:test";
import { csFile, scanViolations } from "./rules-file-fixtures.test.mjs";

const RULES = new Set(["output-parameter", "flag-parameter"]);
const smells = (code, rel = "src/Parser.cs") =>
  scanViolations(csFile(rel, code))
    .filter((violation) => RULES.has(violation.rule))
    .map((v) => `${v.rule} ${v.message.split("(")[0]}`);
const inClass = (head, ...members) =>
  [`public sealed class ${head}`, "{", ...members, "}"].join("\n");

test("output-parameter: an override keeps its base type's ref", () => {
  const code = inClass(
    "IdConverter : JsonConverter<Id>",
    "    public override Id Read(",
    "        ref Utf8JsonReader reader, Type type, JsonOptions options) =>",
    "        new Id(reader.GetString());",
  );
  assert.deepEqual(smells(code), []);
});

test("output-parameter: Deconstruct keeps the out C# requires", () => {
  const code = inClass(
    "Pair",
    "    private int _a;",
    "    public void Deconstruct(out int a, out int b) { a = _a; b = 2; }",
  );
  assert.deepEqual(smells(code), []);
});

test("output-parameter: a chosen ref or out is reported, in is not", () => {
  const code = inClass(
    "Parser",
    "    private int _base;",
    "    public bool TryRead(string s, out int value) { value = _base; }",
    "    public void Bump(ref int counter) { counter += _base; }",
    "    public int Peek(in Big big) => big.X + _base;",
    "    public int Look(ref readonly Big big) => big.X + _base;",
  );
  assert.deepEqual(smells(code), [
    "output-parameter TryRead",
    "output-parameter Bump",
  ]);
});

test("flag-parameter: a parameterized test's bool data column is quiet", () => {
  const code = inClass(
    "ParserTests",
    "    [Theory]",
    '    [InlineData("1", true)]',
    "    public static void Reads(string s, bool want) => Check(s, want);",
    "",
    '    [TestCase("1", true)]',
    "    public void Nunit(string text, bool expected) { }",
    "",
    '    [DataTestMethod, DataRow("1", true)]',
    "    public void MsTest(string text, bool expected) { }",
  );
  assert.deepEqual(smells(code, "tests/ParserTests.cs"), []);
});

test("flag-parameter: a test helper and production code still report", () => {
  const code = inClass(
    "ParserTests",
    "    [Fact]",
    "    public static void Quiet() => Run(false);",
    "    private static void Run(bool verbose) { }",
    "    public void Print(string text, bool verbose) { }",
  );
  assert.deepEqual(smells(code), [
    "flag-parameter Run",
    "flag-parameter Print",
  ]);
});

test("flag-parameter: an override keeps its base type's bool", () => {
  const code = inClass(
    "Handle : SafeResource",
    "    protected override void Dispose(bool disposing) { }",
  );
  assert.deepEqual(smells(code), []);
});

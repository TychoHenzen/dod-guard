import assert from "node:assert/strict";
import { test } from "node:test";
import { csFile, scanViolations } from "./rules-file-fixtures.test.mjs";

const LIB = "../../../../../skills/quality-refactor/scripts/lib";
const { lineIndex } = await import(`${LIB}/offsets.mjs`);
const { findTypes } = await import(`${LIB}/parse-types.mjs`);

const REAL = ["public class Real", "{", "    public void Run() { }", "}"];

function typeNames(lines) {
  const code = lines.join("\n");
  return findTypes(code, "cs", lineIndex(code)).map((type) => type.name);
}

function typesPerFile(lines) {
  return scanViolations(csFile("Program.cs", lines.join("\n")))
    .filter((violation) => violation.rule === "types-per-file")
    .map((violation) => violation.message);
}

const onlyReal = { names: ["Real"], findings: [] };

function scanned(lines) {
  return { names: typeNames(lines), findings: typesPerFile(lines) };
}

test("a region label that reads `class <word>` is not a type", () => {
  const lines = ["#region class helpers", ...REAL, "#endregion"];
  assert.deepEqual(scanned(lines), onlyReal);
});

test("a region after a byte order mark is not a type", () => {
  const lines = ["\uFEFF#region class helpers", ...REAL, "#endregion"];
  assert.deepEqual(scanned(lines), onlyReal);
});

test("a quote or `/*` in a region label hides no code below it", () => {
  const two = "public class Two { }";
  for (const label of ["Player's input", "Files under src/*", 'The "x']) {
    const lines = [`#region ${label}`, ...REAL, two, "#endregion"];
    const found = ["2 types in one file: Real, Two"];
    assert.deepEqual(typesPerFile(lines), found, label);
  }
});

test("a loop variable named `record` is not a type", () => {
  const lines = [
    "foreach (var record in records)",
    "{",
    "    System.Console.WriteLine(record);",
    "}",
    ...REAL,
  ];
  assert.deepEqual(scanned(lines), onlyReal);
});

test("two real top-level types of each kind are both reported", () => {
  const lines = [
    "namespace Demo;",
    "[Flags]",
    "public enum Mode { A }",
    "internal interface IRig<in T> { }",
    "file readonly ref struct Pose { }",
    "public sealed partial record Fluid(int Id);",
    "public readonly record struct Cell(int X);",
    "public static unsafe class Real { }",
  ];
  const names = ["Mode", "IRig", "Pose", "Fluid", "Cell", "Real"];
  assert.deepEqual(typeNames(lines), names);
  assert.deepEqual(typesPerFile(lines), [
    `6 types in one file: ${names.join(", ")}`,
  ]);
});

test("an attribute with brackets and braces keeps its type", () => {
  const lines = [
    "using System;",
    "[Marker(new[] { 1, 2 })]",
    "public class A { }",
    "#if DEBUG",
    "[Marker(new int[] { 3 }), Obsolete]",
    "#endif",
    "public partial class B { }",
  ];
  assert.deepEqual(typesPerFile(lines), ["2 types in one file: A, B"]);
});

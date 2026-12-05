// The TOML forms a ruff width can be written in, and text that only looks like
// one.

import assert from "node:assert/strict";
import { test } from "node:test";
import { at, FALLBACK, resolveIn } from "./formatter-width-test-support.mjs";

const toml = (...lines) => `${lines.join("\n")}\n`;

function widthFrom(t, text) {
  return resolveIn(t, { "pyproject.toml": text }, ["a.py"])[0];
}

const reads = {
  "a trailing comment": toml("[tool.ruff]", "line-length = 88 # as black"),
  "CRLF endings": "[tool.ruff]\r\nline-length = 88\r\n",
  "a dotted key": toml("[tool]", "ruff.line-length = 88"),
  "quoted names": toml('[tool."ruff"]', '"line-length" = 88'),
  "a width after a multi-line array": toml(
    "[tool.ruff]",
    "exclude = [",
    '  "[x]",',
    "]",
    "line-length = 88",
  ),
};

for (const [name, text] of Object.entries(reads)) {
  test(`reads ${name}`, (t) => {
    assert.deepEqual(widthFrom(t, text), at(88, "pyproject.toml"));
  });
}

const ignores = {
  "a header inside a multi-line string": toml(
    "[project]",
    'description = """',
    "[tool.ruff]",
    "line-length = 88",
    '"""',
  ),
  "a commented-out width": toml("[tool.ruff]", "# line-length = 88"),
  "the lint-only width": toml(
    "[tool.ruff.lint.pycodestyle]",
    "max-line-length = 88",
  ),
  "another tool's width": toml("[tool.black]", "line-length = 88"),
  "a width that is not a number": toml("[tool.ruff]", 'line-length = "88"'),
  "a width of zero": toml("[tool.ruff]", "line-length = 0"),
};

for (const [name, text] of Object.entries(ignores)) {
  test(`does not take ${name}`, (t) => {
    assert.deepEqual(widthFrom(t, text), FALLBACK);
  });
}

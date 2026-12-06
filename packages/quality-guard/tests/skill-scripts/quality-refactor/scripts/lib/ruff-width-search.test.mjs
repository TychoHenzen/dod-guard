// Which ruff config decides a Python file's width.

import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { createWidthResolver } from "#quality-guard-formatter-width";
import {
  at,
  FALLBACK,
  resolveIn,
  tempTree,
} from "./formatter-width-test-support.mjs";

const ruff = (width) => `line-length = ${width}\n`;
const pyproject = (width) => `[tool.ruff]\nline-length = ${width}\n`;

function widthIn(t, files) {
  return resolveIn(t, files, ["pkg/a.py"])[0];
}

test("the config nearest the file wins", (t) => {
  const files = { "ruff.toml": ruff(90), "pkg/pyproject.toml": pyproject(100) };
  assert.deepEqual(widthIn(t, files), at(100, "pkg/pyproject.toml"));
});

test("in one directory .ruff.toml beats ruff.toml", (t) => {
  const files = { "pkg/.ruff.toml": ruff(110), "pkg/ruff.toml": ruff(100) };
  assert.deepEqual(widthIn(t, files), at(110, "pkg/.ruff.toml"));
});

test("in one directory ruff.toml beats pyproject.toml", (t) => {
  const files = { "ruff.toml": ruff(100), "pyproject.toml": pyproject(90) };
  assert.deepEqual(widthIn(t, files), at(100, "ruff.toml"));
});

test("a pyproject.toml without a ruff section is skipped", (t) => {
  const files = {
    "pyproject.toml": pyproject(100),
    "pkg/pyproject.toml": '[project]\nname = "pkg"\n',
  };
  assert.deepEqual(widthIn(t, files), at(100, "pyproject.toml"));
});

test("a ruff config without line-length keeps the default", (t) => {
  const files = {
    "ruff.toml": ruff(100),
    "pkg/pyproject.toml": '[tool.ruff.lint]\nselect = ["E"]\n',
  };
  assert.deepEqual(widthIn(t, files), FALLBACK);
});

test("a ruff config that cannot be read keeps the default", (t) => {
  // A directory in the config's place exists but cannot be read as a file.
  const files = { "ruff.toml": ruff(100), "pkg/ruff.toml/x": "" };
  assert.deepEqual(widthIn(t, files), FALLBACK);
});

test("a ruff config above the scan root is not read", (t) => {
  const files = { "ruff.toml": ruff(100) };
  const widthFor = createWidthResolver(join(tempTree(t, files), "inner"));
  assert.deepEqual(widthFor("a.py"), FALLBACK);
});

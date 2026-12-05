// line-length through a real scan of Python files governed by a ruff width.

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  lineFindings,
  lineOf,
  tempTree,
} from "./formatter-width-test-support.mjs";

const found = (length, width, widthSource) => ({
  file: "a.py",
  length,
  severity: length > 120 ? "high" : "medium",
  message: `line is ${length} chars (width ${width})`,
  widthSource,
});

const pyproject = (width) => `[tool.ruff]\nline-length = ${width}\n`;

test("pyproject.toml width 88 passes 85 chars and flags 95", (t) => {
  const root = tempTree(t, {
    "pyproject.toml": pyproject(88),
    "a.py": `${lineOf(85)}\n${lineOf(95)}\n`,
  });
  assert.deepEqual(lineFindings(root), [found(95, 88, "pyproject.toml")]);
});

test("ruff.toml width 100 passes a 95-char line", (t) => {
  const root = tempTree(t, {
    "ruff.toml": "line-length = 100\n",
    "a.py": `${lineOf(95)}\n`,
  });
  assert.deepEqual(lineFindings(root), []);
});

test("an .editorconfig width beats a ruff width", (t) => {
  const root = tempTree(t, {
    ".editorconfig": "[*.py]\nmax_line_length = 120\n",
    "pyproject.toml": pyproject(88),
    "a.py": `${lineOf(95)}\n${lineOf(125)}\n`,
  });
  assert.deepEqual(lineFindings(root), [found(125, 120, ".editorconfig")]);
});

test("a ruff width leaves other languages at the default", (t) => {
  const root = tempTree(t, {
    "ruff.toml": "line-length = 100\n",
    "a.rs": `${lineOf(95)}\n`,
  });
  const [finding] = lineFindings(root);
  assert.equal(finding.message, "line is 95 chars (width 80)");
});

import assert from "node:assert/strict";
import test from "node:test";

import { unquoteGitPath } from "#quality-guard-pr-gate-unquote";

test("a path git did not quote is returned as written", () => {
  assert.equal(unquoteGitPath("src/cafe menu.mjs"), "src/cafe menu.mjs");
  assert.equal(unquoteGitPath("/dev/null"), "/dev/null");
});

test("octal escapes are read as the UTF-8 bytes of the name", () => {
  assert.equal(
    unquoteGitPath('"src/caf\\303\\251 menu.mjs"'),
    "src/caf\u00e9 menu.mjs",
  );
  assert.equal(unquoteGitPath('"\\346\\227\\245.mjs"'), "\u65e5.mjs");
});

test("a name git quotes for a double quote or a backslash is read back", () => {
  assert.equal(unquoteGitPath('"a\\"b.mjs"'), 'a"b.mjs');
  assert.equal(unquoteGitPath('"dir\\\\file.mjs"'), "dir\\file.mjs");
});

test("control characters come back from their short escapes", () => {
  assert.equal(unquoteGitPath('"a\\tb\\nc\\rd.mjs"'), "a\tb\nc\rd.mjs");
  assert.equal(unquoteGitPath('"\\a\\b\\v\\f"'), "\u0007\b\u000b\f");
  assert.equal(unquoteGitPath('"a\\001b"'), "a\u0001b");
});

// core.quotePath=false leaves non-ASCII text bare, but a quote or a control
// character in the same name still makes git quote the whole name.
test("non-ASCII text inside quotes stays as it is", () => {
  assert.equal(
    unquoteGitPath('"src/caf\u00e9 \\"menu\\".mjs"'),
    'src/caf\u00e9 "menu".mjs',
  );
});

test("a name that only starts or ends with a quote is not unquoted", () => {
  assert.equal(unquoteGitPath('"half'), '"half');
  assert.equal(unquoteGitPath('half"'), 'half"');
  assert.equal(unquoteGitPath('"'), '"');
});

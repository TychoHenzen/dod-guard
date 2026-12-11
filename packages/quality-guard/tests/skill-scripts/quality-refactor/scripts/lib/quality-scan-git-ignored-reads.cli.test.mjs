// A scan reads more than the files its walk collects: the sibling files of a
// C# partial type, the targets that comments name, and the root entry points.
// Each read must leave out what git ignores, as the walk does, so a local scan
// reports what CI's fresh checkout reports. Outside git the same folder is
// read as before.

import assert from "node:assert/strict";
import test from "node:test";
import { project, scanJson } from "./git-ignored-test-support.mjs";

// The message of each finding of one rule.
function findings(t, { inGit, tracked, scratch, paths, rule }) {
  const root = project(t, { inGit, tracked, scratch });
  return scanJson(root, paths, [`--rules=${rule}`]).violations.map(
    (violation) => violation.message,
  );
}

function partialClass(methods) {
  const body = Array.from(
    { length: methods },
    (_, index) => `    public int Value${index}() => ${index};`,
  );
  return ["namespace Game;", "", "public partial class Foo", "{", ...body, "}"]
    .concat("")
    .join("\n");
}

test("a git-ignored partial sibling adds no partial-type-length", (t) => {
  const tracked = {
    ".gitignore": "*.Local.cs\n",
    "Foo.cs": partialClass(60),
  };
  const scratch = { "Foo.Local.cs": partialClass(60) };
  const options = { tracked, scratch, paths: ["Foo.cs"] };
  const rule = "partial-type-length";
  assert.deepEqual(findings(t, { ...options, inGit: true, rule }), []);
  assert.deepEqual(findings(t, { ...options, inGit: false, rule }), [
    "partial class Foo spans 2 files totaling 130 lines",
  ]);
});

test("a comment naming a git-ignored file is still missing its target", (t) => {
  const tracked = {
    ".gitignore": "reports/\n",
    "src/subject.ts": [
      "// @see reports/notes.ts#Notes",
      "// @config reports/app.json:mode",
      "export const value = 1;",
      "",
    ].join("\n"),
  };
  const scratch = {
    "reports/notes.ts": "export class Notes {}\n",
    "reports/app.json": '{"mode":"fast"}\n',
  };
  const options = { tracked, scratch, paths: ["src"] };
  const rule = "comment-missing-reference";
  assert.deepEqual(findings(t, { ...options, inGit: true, rule }), [
    "comment references missing repository target: reports/notes.ts",
    "comment references missing configuration key: mode",
  ]);
  assert.deepEqual(findings(t, { ...options, inGit: false, rule }), []);
});

test("a git-ignored root entry point leaves the environment findings", (t) => {
  const tracked = { ".gitignore": "package.json\n", "src/a.mjs": "run();\n" };
  const scratch = {
    "package.json":
      '{"scripts":{"build":"node build.mjs","test":"node --test"}}\n',
  };
  const options = { tracked, scratch, paths: ["src"] };
  for (const rule of ["build-entrypoint", "test-entrypoint"]) {
    const inGit = findings(t, { ...options, inGit: true, rule });
    assert.equal(inGit.length, 1, rule);
    assert.match(inGit[0], /no supported root entry point/);
    assert.deepEqual(findings(t, { ...options, inGit: false, rule }), []);
  }
});

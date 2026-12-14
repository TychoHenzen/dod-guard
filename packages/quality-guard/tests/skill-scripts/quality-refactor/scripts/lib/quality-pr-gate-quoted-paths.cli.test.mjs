import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { lineOf } from "./formatter-width-test-support.mjs";
import {
  git,
  pullRequest,
  runGate,
} from "./quality-pr-gate-cli-test-support.mjs";

// git writes a path with a non-ASCII byte as a quoted C string unless the
// repository sets core.quotePath, and these repos keep git's defaults. No
// biome.json here, so LONG is a medium finding under the scanner's fallback
// 80/120 limits, which is the severity the gate blocks on.
const LONG = lineOf(100);
const SHORT = "x();";
const ACCENTED = "src/caf\u00e9 menu.mjs";
const SPACED = "src/cafe menu.mjs";

test("a new finding in a file with an accented name blocks the pull request", (t) => {
  const repo = pullRequest(t, {
    base: { [ACCENTED]: `${SHORT}\n` },
    head: { [ACCENTED]: `${SHORT}\n${LONG}\n` },
  });
  const result = runGate(repo);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /^src\/caf\u00e9 menu\.mjs:2 line-length/m);
  assert.match(
    result.stderr,
    /quality-pr-gate: 1 new finding\(s\) block this pull request/,
  );
});

test("removing an old finding from an accented file pays the quota", (t) => {
  const repo = pullRequest(t, {
    base: { [ACCENTED]: `${LONG}\n` },
    head: { [ACCENTED]: `${SHORT}\n` },
  });
  const result = runGate(repo);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /quota met/);
  assert.match(result.stdout, /removed 1 pre-existing finding\(s\):/);
  assert.match(result.stdout, /caf\u00e9 menu\.mjs:1` line-length/);
  assert.match(
    readFileSync(result.comment, "utf8"),
    /Pre-existing findings removed by this pull request \(1\)/,
  );
});

test("a file with a space and only ASCII letters is still matched", (t) => {
  const repo = pullRequest(t, {
    base: { [SPACED]: `${SHORT}\n` },
    head: { [SPACED]: `${SHORT}\n${LONG}\n` },
  });
  const result = runGate(repo);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /^src\/cafe menu\.mjs:2 line-length/m);
});

// The rename row holds the old path in plain text and the new one quoted. The
// old finding only pairs with its moved line when both paths are read back, so
// it stays an open old finding. An unpaired one would read as a new finding.
test("a rename into an accented name still pairs old and new path", (t) => {
  const repo = pullRequest(t, {
    base: { [SPACED]: `${LONG}\n${SHORT}\n` },
    head: { [SPACED]: `${LONG}\n${SHORT}\ny();\n` },
  });
  git(repo, "mv", SPACED, ACCENTED);
  git(repo, "commit", "-q", "-m", "rename");
  const result = runGate(repo);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /quota NOT met/);
  assert.doesNotMatch(result.stderr, /block this pull request/);
  assert.match(
    readFileSync(result.report, "utf8"),
    /Pre-existing findings still open in the changed files \(1\)/,
  );
});

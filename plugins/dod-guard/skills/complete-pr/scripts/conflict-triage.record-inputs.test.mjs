// The --answers and --verification files of `conflict-triage.mjs record` (#1447): a list of the entries the
// record prints is rendered, and any other shape is a usage error that names the expected list.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import test from "node:test";
import { fileURLToPath } from "node:url";

const COMMAND = fileURLToPath(new URL("./conflict-triage.mjs", import.meta.url));
const SHA_LENGTH = 40;
const STATE = { conflicts: [], recordedBase: "b".repeat(SHA_LENGTH), trustedHead: "c".repeat(SHA_LENGTH) };
const USAGE_ERROR = 2;
const CRASH = /conflict-triage failed:/;
const ANSWER_LINE = /- Q1: the base renamed it \(a\.mjs:4\)/;
const VERIFICATION_LINE = /- npm test: passed/;
const NONE_LINE = /- none/;
const EXPECTED_LISTS = [
  ["answers", /--answers must name a JSON list of entries \{ id, fact, citation \}/],
  ["verification", /--verification must name a JSON list of entries \{ name, result \}/],
];
const NOT_ENTRIES = [
  ["an object with a results list", { results: [] }],
  ["a list of strings", ["npm test passed"]],
  [
    "a list with an entry that lacks a field",
    [
      { id: "Q1", fact: "x" },
      { id: "Q2", fact: "y", citation: "a:1" },
    ],
  ],
  ["a list with a field that is not text", [{ id: "Q1", fact: "x", citation: 1, name: "npm test", result: 0 }]],
];

function inWorkspace(work) {
  const root = mkdtempSync(join(tmpdir(), "conflict-triage-record-"));
  const repository = join(root, "work");
  const scratch = join(root, "scratch");
  mkdirSync(scratch);
  spawnSync("git", ["init", "-q", "-b", "master", repository], { encoding: "utf8" });
  const state = join(scratch, "triage.json");
  writeFileSync(state, JSON.stringify(STATE));
  try {
    return work({ repository, scratch, state });
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
}

function record({ repository, state }, flag, file) {
  const args = ["record", "--state", state, `--${flag}`, file];
  return spawnSync(process.execPath, [COMMAND, ...args], { cwd: repository, encoding: "utf8", windowsHide: true });
}

function recordWith(flag, content) {
  return inWorkspace((workspace) => {
    const file = join(workspace.scratch, `${flag}.json`);
    writeFileSync(file, JSON.stringify(content));
    return record(workspace, flag, file);
  });
}

for (const [flag, expected] of EXPECTED_LISTS) {
  for (const [name, content] of NOT_ENTRIES) {
    test(`record refuses --${flag} holding ${name} as a usage error that names the expected list`, () => {
      const result = recordWith(flag, content);
      assert.equal(result.status, USAGE_ERROR, result.stderr);
      assert.match(result.stderr, expected);
      assert.doesNotMatch(result.stderr, CRASH);
    });
  }
}

test("record renders a list of answer entries and a list of verification entries", () => {
  const answers = recordWith("answers", [{ id: "Q1", fact: "the base renamed it", citation: "a.mjs:4" }]);
  assert.equal(answers.status, 0, answers.stderr);
  assert.match(answers.stdout, ANSWER_LINE);
  const verification = recordWith("verification", [{ name: "npm test", result: "passed" }]);
  assert.equal(verification.status, 0, verification.stderr);
  assert.match(verification.stdout, VERIFICATION_LINE);
});

test("record renders an empty list of answers or verification results as none", () => {
  for (const flag of ["answers", "verification"]) {
    const result = recordWith(flag, []);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, NONE_LINE);
  }
});

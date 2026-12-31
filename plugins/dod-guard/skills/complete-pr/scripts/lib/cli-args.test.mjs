import assert from "node:assert/strict";
import test from "node:test";
import { parseArguments } from "./cli-args.mjs";

const HEAD = ["0123456789", "abcdef0123", "456789abcd", "ef01234567"].join("");
const BASE = ["owner/repo", "24"];
const REPO_DIR = "C:/work/repo";
const PUSHED = [...BASE, "--pushed-head", HEAD];
const FIRST_CHILD = 31;
const SECOND_CHILD = 32;

test("parses normal completion with a pushed head", () => {
  assert.deepEqual(parseArguments([...PUSHED, "--ordinary"]), {
    children: [],
    dryRun: false,
    excludeAncestor: null,
    handoffFile: null,
    noLinkedIssue: false,
    ordinary: true,
    pullNumber: 24,
    pushedHead: HEAD,
    recoverMerged: false,
    repoDir: null,
    repository: "owner/repo",
    squash: false,
    squashBody: null,
    squashTitle: null,
  });
});

test("parses the structured route with a handoff file and its children", () => {
  const children = `${FIRST_CHILD},${SECOND_CHILD}`;
  const request = parseArguments([...PUSHED, "--handoff-file", "handoff.md", "--children", children]);

  assert.equal(request.handoffFile, "handoff.md");
  assert.deepEqual(request.children, [FIRST_CHILD, SECOND_CHILD]);
  assert.equal(request.ordinary, false);
});

test("accepts --repo-dir before or after the other flags", () => {
  const before = parseArguments([...BASE, "--repo-dir", REPO_DIR, "--pushed-head", HEAD, "--ordinary"]);
  const after = parseArguments([...PUSHED, "--repo-dir", REPO_DIR, "--ordinary"]);

  assert.deepEqual(before, after);
  assert.equal(before.repoDir, REPO_DIR);
});

test("parses merged recovery with a dry run and a checkout", () => {
  const request = parseArguments([...BASE, "--recover-merged", "--dry-run", "--repo-dir", REPO_DIR, "--ordinary"]);

  assert.equal(request.recoverMerged, true);
  assert.equal(request.dryRun, true);
  assert.equal(request.pushedHead, null);
});

test("leaves the dry run off unless it is requested", () => {
  assert.equal(parseArguments([...BASE, "--recover-merged", "--ordinary"]).dryRun, false);
});

test("accepts --no-linked-issue for normal completion and for merged recovery", () => {
  assert.equal(parseArguments([...PUSHED, "--no-linked-issue"]).noLinkedIssue, true);
  assert.equal(parseArguments([...BASE, "--recover-merged", "--no-linked-issue"]).noLinkedIssue, true);
});

test("leaves --no-linked-issue off unless it is requested", () => {
  assert.equal(parseArguments([...BASE, "--recover-merged", "--ordinary"]).noLinkedIssue, false);
});

test("accepts an explicit squash only for normal completion", () => {
  const flags = [
    "--squash",
    "--squash-title",
    "Clean title",
    "--squash-body",
    "Clean body",
    "--exclude-ancestor",
    HEAD,
  ];
  assert.equal(parseArguments([...PUSHED, "--ordinary", ...flags]).squash, true);
  assert.equal(parseArguments([...PUSHED, "--ordinary", "--squash"]), null);
  assert.equal(parseArguments([...BASE, "--recover-merged", "--ordinary", "--squash"]), null);
});

const rejected = [
  ["a missing pushed head", [...BASE, "--ordinary"]],
  ["a malformed pushed head", [...BASE, "--pushed-head", "not-a-sha", "--ordinary"]],
  ["a dry run without recovery", [...PUSHED, "--dry-run", "--ordinary"]],
  ["recovery with a pushed head", [...BASE, "--recover-merged", "--pushed-head", HEAD, "--ordinary"]],
  ["a --repo-dir with no value", [...PUSHED, "--ordinary", "--repo-dir"]],
  ["an unknown flag", [...PUSHED, "--ordinary", "--force"]],
  ["an inherited property name used as a flag", [...PUSHED, "--ordinary", "constructor"]],
  ["a zero pull request number", ["owner/repo", "0", "--pushed-head", HEAD, "--ordinary"]],
  ["no repository", ["", "24", "--pushed-head", HEAD, "--ordinary"]],
  ["no delivery route", [...PUSHED]],
  ["two delivery routes", [...PUSHED, "--ordinary", "--no-linked-issue"]],
  ["children on the ordinary route", [...PUSHED, "--ordinary", "--children", "31"]],
  ["an empty entry in the children list", [...PUSHED, "--handoff-file", "h.md", "--children", "31,,32"]],
  ["a --handoff-file with no value", [...PUSHED, "--handoff-file"]],
];

for (const [name, argv] of rejected) {
  test(`rejects ${name}`, () => {
    assert.equal(parseArguments(argv), null);
  });
}
